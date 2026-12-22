import { Material } from "@babylonjs/core/Materials/material";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Card, Suit, Rank } from "../../game/Card";
import { Constants } from "../../Constants";
import { Logger } from "../../utils/Logger";
import { createCardBackTexture } from "./CardBackTexture";
import { CardTextureCache } from "./CardTextureCache";

/** Builds card meshes and owns their shared back, side, dimmed, and busted materials. */
export class CardMeshFactory {
    private static readonly SUBMESH_PLUS_Z = 0;
    private static readonly SUBMESH_MINUS_Z = 1;
    private static readonly MATIDX_FACE = 0;
    private static readonly MATIDX_BACK = 1;
    private static readonly MATIDX_SIDE = 2;

    private readonly scene: Scene;
    private readonly root: TransformNode;
    private textureCache: CardTextureCache;
    private cardBackMaterial: StandardMaterial | null = null;
    private cardSideMaterial: StandardMaterial | null = null;
    private dimmedMaterial: StandardMaterial | null = null;
    private bustedMaterial: StandardMaterial | null = null;
    /** Plain materials for faces that failed to load, by name. */
    private readonly errorMaterials = new Map<string, StandardMaterial>();

    /** @param root The table the cards belong to. Their positions are measured from it. */
    constructor(root: TransformNode, textureCache: CardTextureCache) {
        this.scene = root.getScene();
        this.root = root;
        this.textureCache = textureCache;
    }

    public getCardBackMaterial(): StandardMaterial {
        if (!this.cardBackMaterial) {
            this.cardBackMaterial = this.createCardBackMaterialInternal();
        }
        return this.cardBackMaterial!;
    }

    public getCardSideMaterial(): StandardMaterial {
        if (!this.cardSideMaterial) {
            this.cardSideMaterial = new StandardMaterial("cardSideMat", this.scene);
            this.cardSideMaterial.diffuseColor = new Color3(0.85, 0.85, 0.85);
            this.cardSideMaterial.specularColor = new Color3(0.05, 0.05, 0.05);
            this.cardSideMaterial.disableDepthWrite = true; // Make consistent with other card materials
        }
        return this.cardSideMaterial;
    }

    public getDimmedMaterial(): StandardMaterial {
        if (!this.dimmedMaterial) {
            this.dimmedMaterial = new StandardMaterial("dimmedOverlayMat", this.scene);
            this.dimmedMaterial.diffuseColor = new Color3(0.2, 0.2, 0.2); // Dark gray
            this.dimmedMaterial.alpha = 0.6; // Semi-transparent
            this.dimmedMaterial.transparencyMode = Material.MATERIAL_ALPHABLEND;
            this.dimmedMaterial.disableDepthWrite = true;
        }
        return this.dimmedMaterial;
    }

    public getBustedMaterial(): StandardMaterial {
        if (!this.bustedMaterial) {
            this.bustedMaterial = new StandardMaterial("bustedOverlayMat", this.scene);
            this.bustedMaterial.diffuseColor = new Color3(0.6, 0.1, 0.1); // Dark red
            this.bustedMaterial.alpha = 0.5; // Semi-transparent
            this.bustedMaterial.transparencyMode = Material.MATERIAL_ALPHABLEND;
            this.bustedMaterial.disableDepthWrite = true;
        }
        return this.bustedMaterial;
    }

    /** Creates an empty card mesh with back and side submeshes; the face is applied separately. */
    public createCardMesh(card: Card, multiMaterialName: string = `multiMat_${card.getUniqueId()}`): Mesh {
        return this.buildCardMesh(`card_${card.getUniqueId()}`, multiMaterialName, null);
    }

    /**
     * Creates a face-down card known only by its opaque server id. Both large faces use the
     * back material, so the mesh holds no suit or rank and never loads a face texture.
     */
    public createHiddenCardMesh(opaqueId: string): Mesh {
        return this.buildCardMesh(`card_${opaqueId}`, `multiMat_${opaqueId}`, this.getCardBackMaterial());
    }

    /**
     * Gives a hidden card mesh its real face once the server reveals it, so the caller can run
     * the normal flip animation on the same mesh.
     */
    public applyRevealedFaceToMesh(mesh: Mesh, suit: Suit, rank: Rank): Promise<void> {
        return this.applyCardFace(new Card(suit, rank), mesh);
    }

    /** Loads the card's face material from the SVG cache and assigns it to the mesh. */
    public async applyCardFace(card: Card, mesh: Mesh): Promise<void> {
        const faceMaterial = await this.textureCache.getCardFaceMaterial(card);
        if (faceMaterial !== null) {
            this.setCardFaceMaterial(mesh, faceMaterial);
        }
    }

    /** Assigns the face submesh material on an existing card mesh. */
    public setCardFaceMaterial(mesh: Mesh, material: StandardMaterial): void {
        // A restore can clear the table while CardMeister is loading the face.
        if (!mesh.isDisposed() && mesh.material instanceof MultiMaterial) {
            mesh.material.subMaterials[CardMeshFactory.MATIDX_FACE] = material;
        }
    }

    /** Gets or creates a cached solid-colour error material for a face that failed to load. */
    public getOrCreateErrorMaterial(name: string, diffuseColor: Color3, emissiveColor: Color3): StandardMaterial {
        let errorMaterial = this.errorMaterials.get(name);
        if (errorMaterial === undefined) {
            errorMaterial = new StandardMaterial(name, this.scene);
            errorMaterial.diffuseColor = diffuseColor;
            errorMaterial.emissiveColor = emissiveColor;
            errorMaterial.backFaceCulling = false;
            this.errorMaterials.set(name, errorMaterial);
        }
        return errorMaterial;
    }

    /** Removes a card's overlay, material, and mesh from the scene. */
    public disposeCardMesh(mesh: Mesh): void {
        this.scene.stopAnimation(mesh);
        const overlay = mesh.getChildMeshes().find((m) => m.name === `${mesh.name}_overlay`);
        overlay?.dispose();
        mesh.material?.dispose();
        mesh.dispose();
    }

    /** The shared card materials in the order used for toggling depth writing. */
    public getSharedMaterials(): (StandardMaterial | null)[] {
        return [this.cardBackMaterial, this.cardSideMaterial];
    }

    /** Disposes the shared materials so the next use recreates them. */
    public disposeSharedMaterials(): void {
        if (this.cardBackMaterial) {
            // Unlike the others, the back owns a texture.
            this.cardBackMaterial.dispose(false, true);
            this.cardBackMaterial = null;
        }
        if (this.cardSideMaterial) {
            this.cardSideMaterial.dispose();
            this.cardSideMaterial = null;
        }
        if (this.dimmedMaterial) {
            this.dimmedMaterial.dispose();
            this.dimmedMaterial = null;
        }
        if (this.bustedMaterial) {
            this.bustedMaterial.dispose();
            this.bustedMaterial = null;
        }
        this.errorMaterials.forEach((material) => material.dispose());
        this.errorMaterials.clear();
    }

    private buildCardMesh(meshName: string, multiMaterialName: string, faceMaterial: StandardMaterial | null): Mesh {
        const cardMesh = this.createCardBox(meshName);

        cardMesh.parent = this.root;
        const multiMat = new MultiMaterial(multiMaterialName, this.scene);
        multiMat.subMaterials[CardMeshFactory.MATIDX_FACE] = faceMaterial;
        multiMat.subMaterials[CardMeshFactory.MATIDX_BACK] = this.getCardBackMaterial();
        multiMat.subMaterials[CardMeshFactory.MATIDX_SIDE] = this.getCardSideMaterial();
        cardMesh.material = multiMat;

        cardMesh.subMeshes = [];
        const verticesCount = cardMesh.getTotalVertices();
        new SubMesh(CardMeshFactory.MATIDX_BACK, 0, verticesCount, 0, 6, cardMesh); // +Z face of box -> Back Material
        new SubMesh(CardMeshFactory.MATIDX_FACE, 0, verticesCount, 6, 6, cardMesh); // -Z face of box -> Face Material
        new SubMesh(CardMeshFactory.MATIDX_SIDE, 0, verticesCount, 12, 6, cardMesh); // +X face
        new SubMesh(CardMeshFactory.MATIDX_SIDE, 0, verticesCount, 18, 6, cardMesh); // -X face
        new SubMesh(CardMeshFactory.MATIDX_SIDE, 0, verticesCount, 24, 6, cardMesh); // +Y face
        new SubMesh(CardMeshFactory.MATIDX_SIDE, 0, verticesCount, 30, 6, cardMesh); // -Y face

        return cardMesh;
    }

    private createCardBox(meshName: string): Mesh {
        const backUV = new Vector4(0, 0, 1, 1);
        const faceUV = new Vector4(0, 0, 1, 1);
        const sideUV = new Vector4(0, 0, 0.01, 0.01); // Small UV area for solid color
        const boxFaceUVs: Vector4[] = [];
        boxFaceUVs[CardMeshFactory.SUBMESH_MINUS_Z] = faceUV; // Face texture on -Z
        boxFaceUVs[CardMeshFactory.SUBMESH_PLUS_Z] = backUV; // Back texture on +Z
        for (let i = 2; i < 6; i++) boxFaceUVs[i] = sideUV; // Sides

        return MeshBuilder.CreateBox(
            meshName,
            {
                width: Constants.CARD_WIDTH,
                height: Constants.CARD_HEIGHT,
                depth: Constants.CARD_DEPTH,
                faceUV: boxFaceUVs,
                wrap: false, // Important for correct UV mapping on box faces if faceUV is used this way
            },
            this.scene,
        );
    }

    private createCardBackMaterialInternal(): StandardMaterial {
        // Not looked up by name: the seat preview's factory shares the scene and disposes its own.
        const material = new StandardMaterial("cardBackMatDynamic", this.scene);
        material.backFaceCulling = false;
        material.specularColor = new Color3(0.1, 0.1, 0.1);
        material.diffuseColor = Color3.White();

        try {
            const texture = createCardBackTexture(this.scene, "dynamicCardBackTexture", "card");

            material.diffuseTexture = texture;
            material.useAlphaFromDiffuseTexture = true;
            material.transparencyMode = Material.MATERIAL_ALPHABLEND;
            material.disableDepthWrite = true;
        } catch (error) {
            Logger.error("[CardViz] CRITICAL error during dynamic back material creation:", error);
            material.diffuseColor = new Color3(1.0, 0.6, 0.6);
        }
        return material;
    }
}
