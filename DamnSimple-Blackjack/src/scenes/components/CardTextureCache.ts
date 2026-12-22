import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Scene } from "@babylonjs/core/scene";
import { Card } from "../../game/Card";
import { Constants, QualityLevel, QualitySettings, DEFAULT_QUALITY_LEVEL } from "../../Constants";
import { Logger } from "../../utils/Logger";
import { CardImageLoader, CardImageSource } from "./CardImageLoader";

/**
 * Loads card face materials once each and keeps them until the quality changes or the scene
 * goes. Each material owns its texture. All cached faces are the current texture size.
 */
export class CardTextureCache {
    private readonly scene: Scene;
    private readonly images: CardImageSource;
    private textureSize: number = QualitySettings[DEFAULT_QUALITY_LEVEL].textureSize;
    private readonly faces: Map<string, StandardMaterial> = new Map();
    private readonly pendingFaces: Map<string, Promise<StandardMaterial | null>> = new Map();
    /** Goes up when the caches are emptied, so a load that started before then knows it is unwanted. */
    private generation = 0;
    private disposed = false;

    constructor(scene: Scene, images: CardImageSource = new CardImageLoader()) {
        this.scene = scene;
        this.images = images;
    }

    /** Changes the size of card faces. Faces of another size are disposed; request them again. */
    public setQualityLevel(level: QualityLevel): void {
        const textureSize = QualitySettings[level].textureSize;
        if (this.textureSize === textureSize) {
            return;
        }
        Logger.debug(`[CardViz] Card face textures go from ${this.textureSize} to ${textureSize} pixels wide.`);
        this.textureSize = textureSize;
        this.disposeCaches();
    }

    /** Disposes every cached face and abandons any still loading. */
    public disposeCaches(): void {
        this.generation++;
        this.pendingFaces.clear();
        for (const material of this.faces.values()) {
            material.dispose(false, true);
        }
        this.faces.clear();
    }

    /** Disposes the cached faces and the image source. Later requests get no face. */
    public dispose(): void {
        this.disposed = true;
        this.disposeCaches();
        this.images.dispose();
    }

    /** The cached face materials, for toggling shared render properties. */
    public getFaceMaterials(): Iterable<StandardMaterial> {
        return this.faces.values();
    }

    /**
     * The material for a card's face, shared by every copy of that card. Null means the caches
     * were emptied while it loaded, so the caller has nothing to apply. Rejects when the face
     * cannot be drawn; a failure is not cached, so the next request tries again.
     */
    public async getCardFaceMaterial(card: Card): Promise<StandardMaterial | null> {
        if (this.disposed) {
            return null;
        }
        const cid = card.getCid();
        const ready = this.faces.get(cid);
        if (ready !== undefined) {
            return ready;
        }
        let pending = this.pendingFaces.get(cid);
        if (pending === undefined) {
            pending = this.loadFace(cid);
            this.pendingFaces.set(cid, pending);
        }
        return pending;
    }

    private async loadFace(cid: string): Promise<StandardMaterial | null> {
        const generation = this.generation;
        const width = this.textureSize;
        const height = width * Constants.CARD_ASPECT_RATIO;
        try {
            const image = await this.images.load(cid, width, height);
            if (generation !== this.generation) {
                return null;
            }
            const material = this.createFaceMaterial(cid, image, width, height);
            this.faces.set(cid, material);
            return material;
        } catch (error) {
            if (generation !== this.generation) {
                return null;
            }
            throw error;
        } finally {
            if (generation === this.generation) {
                this.pendingFaces.delete(cid);
            }
        }
    }

    private createFaceMaterial(cid: string, image: CanvasImageSource, width: number, height: number): StandardMaterial {
        const texture = new DynamicTexture(`dynamic_svg_${cid}_${width}`, { width, height }, this.scene, true);
        texture.hasAlpha = true;
        texture.getContext().drawImage(image, 0, 0, width, height);
        texture.update(true);

        const material = new StandardMaterial(`svgMat_${cid}_${width}`, this.scene);
        material.backFaceCulling = false;
        material.specularColor = new Color3(0.1, 0.1, 0.1);
        material.disableDepthWrite = true;
        material.diffuseColor = Color3.White();
        material.diffuseTexture = texture;
        material.useAlphaFromDiffuseTexture = true;
        material.transparencyMode = Material.MATERIAL_ALPHABLEND;
        return material;
    }
}
