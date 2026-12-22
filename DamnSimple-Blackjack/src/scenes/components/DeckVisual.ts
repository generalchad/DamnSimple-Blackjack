import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import { Constants } from "../../Constants";
import { createCardBackTexture } from "./CardBackTexture";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { deckStackHeight } from "./DeckStack";

/**
 * How far each slab of the deck has slipped and turned, bottom slab first.
 * A real deck is never perfectly square, and from straight above these slivers are
 * what make it read as a stack of cards and not a box. The top slab stays square
 * because a dealt card starts from exactly there.
 */
const SLAB_SLIPS = [
    { x: 0.022, z: -0.016, yaw: 0.03 },
    { x: -0.018, z: 0.012, yaw: -0.022 },
    { x: 0.01, z: 0.02, yaw: 0.014 },
    { x: -0.012, z: -0.01, yaw: -0.032 },
    { x: 0.016, z: 0.006, yaw: 0.02 },
    { x: 0, z: 0, yaw: 0 },
];

const CORNER_SEGMENTS = 6;
const SUBMATERIAL_TOP = 0;
const SUBMATERIAL_EDGE = 1;
/** Lifts the deck and its shadow just off the felt so neither flickers against it. */
const FELT_CLEARANCE = 0.004;
/** Fraction of the remaining height difference closed each second when the shoe changes size. */
const HEIGHT_FOLLOW_RATE = 8;
const SHADOW_MARGIN = 0.45;

/**
 * The deck on the table: a stack of rounded slabs with a card back on top, as tall as the
 * number of cards left in the shoe. It only draws; the model says how many cards remain.
 */
export class DeckVisual {
    private readonly scene: Scene;
    private readonly getCardsRemaining: () => number;
    private readonly root: TransformNode;
    private readonly slabs: Mesh[] = [];
    private readonly shadow: Mesh;
    private readonly heightObserver: Nullable<Observer<Scene>>;
    private height: number;

    constructor(tableRoot: TransformNode, position: Vector3, getCardsRemaining: () => number) {
        const scene = tableRoot.getScene();
        this.scene = scene;
        this.getCardsRemaining = getCardsRemaining;
        this.root = new TransformNode("deck", scene);
        this.root.parent = tableRoot;
        this.root.position = new Vector3(position.x, FELT_CLEARANCE, position.z);

        this.shadow = this.createShadow();
        const firstSlab = this.createSlab();
        SLAB_SLIPS.forEach((slip, index) => {
            const slab = index === 0 ? firstSlab : firstSlab.clone(`deckSlab${index}`);
            slab.parent = this.root;
            slab.position.x = slip.x;
            slab.position.z = slip.z;
            slab.rotation.y = slip.yaw;
            slab.isPickable = false;
            this.slabs.push(slab);
        });

        this.height = deckStackHeight(this.getCardsRemaining());
        this.layOutSlabs();
        this.heightObserver = scene.onBeforeRenderObservable.add(() => this.followCardsRemaining());
    }

    public dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.heightObserver);
        this.root.dispose(false, true);
    }

    /** Eases the stack toward the height the shoe now calls for, so a reshuffle grows it back smoothly. */
    private followCardsRemaining(): void {
        const target = deckStackHeight(this.getCardsRemaining());
        const difference = target - this.height;
        if (difference === 0) {
            return;
        }
        const seconds = this.scene.getEngine().getDeltaTime() / 1000;
        const isCloseEnough = Math.abs(difference) < Constants.DECK_CARD_THICKNESS / 4;
        this.height = isCloseEnough ? target : this.height + difference * Math.min(1, seconds * HEIGHT_FOLLOW_RATE);
        this.layOutSlabs();
    }

    private layOutSlabs(): void {
        const slabHeight = this.height / this.slabs.length;
        this.slabs.forEach((slab, index) => {
            slab.position.y = index * slabHeight;
            slab.scaling.y = slabHeight;
            slab.setEnabled(slabHeight > 0);
        });
        this.shadow.setEnabled(this.height > 0);
    }

    /** One slab, one unit tall so that scaling.y is its height: a card back on top and paper edges around it. */
    private createSlab(): Mesh {
        const slab = new Mesh("deckSlab0", this.scene);
        const { vertexData, topIndexCount } = buildSlabVertexData();
        vertexData.applyToMesh(slab);

        const top = new StandardMaterial("deckTopMat", this.scene);
        top.diffuseTexture = createCardBackTexture(this.scene, "deckTopTexture", "sheet");
        top.specularColor = new Color3(0.1, 0.1, 0.1);

        const edge = new StandardMaterial("deckEdgeMat", this.scene);
        edge.diffuseColor = new Color3(0.93, 0.92, 0.88);
        edge.specularColor = Color3.Black();

        const material = new MultiMaterial("deckSlabMat", this.scene);
        material.subMaterials[SUBMATERIAL_TOP] = top;
        material.subMaterials[SUBMATERIAL_EDGE] = edge;
        slab.material = material;

        const vertexCount = slab.getTotalVertices();
        const indexCount = slab.getTotalIndices();
        slab.subMeshes = [];
        new SubMesh(SUBMATERIAL_TOP, 0, vertexCount, 0, topIndexCount, slab);
        new SubMesh(SUBMATERIAL_EDGE, 0, vertexCount, topIndexCount, indexCount - topIndexCount, slab);
        return slab;
    }

    /** A soft dark patch on the felt. The table has no real shadows, and without one the deck floats. */
    private createShadow(): Mesh {
        const shadow = MeshBuilder.CreateGround(
            "deckShadow",
            { width: Constants.CARD_WIDTH + SHADOW_MARGIN, height: Constants.CARD_HEIGHT + SHADOW_MARGIN },
            this.scene,
        );
        shadow.parent = this.root;
        shadow.position.y = -FELT_CLEARANCE / 2;
        shadow.alphaIndex = SURFACE_DRAW_ORDER;
        shadow.isPickable = false;

        const material = new StandardMaterial("deckShadowMat", this.scene);
        material.diffuseColor = Color3.Black();
        material.specularColor = Color3.Black();
        material.opacityTexture = this.createShadowTexture();
        material.disableDepthWrite = true;
        shadow.material = material;
        return shadow;
    }

    private createShadowTexture(): DynamicTexture {
        const size = 128;
        const texture = new DynamicTexture("deckShadowTexture", size, this.scene, true);
        texture.hasAlpha = true;
        const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
        // The quad is taller than it is wide, so the same world margin is a different share of each axis.
        const marginX = (SHADOW_MARGIN / (Constants.CARD_WIDTH + SHADOW_MARGIN)) * size;
        const marginY = (SHADOW_MARGIN / (Constants.CARD_HEIGHT + SHADOW_MARGIN)) * size;

        // Only the blur lands on the canvas: the rectangle itself is drawn far off to the left.
        const farAway = size * 4;
        ctx.clearRect(0, 0, size, size);
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = marginY / 2;
        ctx.shadowOffsetX = farAway;
        ctx.fillStyle = "#000";
        ctx.fillRect(marginX / 2 - farAway, marginY / 2, size - marginX, size - marginY);
        texture.update(false);
        return texture;
    }
}

/**
 * A card-shaped prism from y = 0 to y = 1, with the top cap first in the index buffer.
 * There is no bottom cap: the deck sits on the table and is only ever seen from above.
 */
function buildSlabVertexData(): { vertexData: VertexData; topIndexCount: number } {
    const outline = cardOutline();
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Top cap: a fan around the centre, mapped so the whole card back covers it.
    positions.push(0, 1, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);
    outline.forEach(({ x, z }) => {
        positions.push(x, 1, z);
        normals.push(0, 1, 0);
        uvs.push(x / Constants.CARD_WIDTH + 0.5, z / Constants.CARD_HEIGHT + 0.5);
    });
    outline.forEach((_, i) => {
        indices.push(0, 1 + i, 1 + ((i + 1) % outline.length));
    });
    const topIndexCount = indices.length;

    // Edges: one flat quad per outline segment, with its own vertices so the lighting stays faceted.
    outline.forEach((from, i) => {
        const to = outline[(i + 1) % outline.length];
        const length = Math.hypot(to.x - from.x, to.z - from.z);
        const normal = { x: (to.z - from.z) / length, z: -(to.x - from.x) / length };
        const first = positions.length / 3;
        positions.push(from.x, 0, from.z, to.x, 0, to.z, from.x, 1, from.z, to.x, 1, to.z);
        for (let corner = 0; corner < 4; corner++) {
            normals.push(normal.x, 0, normal.z);
            uvs.push(0, 0);
        }
        indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    });

    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.indices = indices;
    return { vertexData, topIndexCount };
}

/** The rounded outline of a card lying flat, counter-clockwise seen from above. */
function cardOutline(): { x: number; z: number }[] {
    const radius = Constants.CARD_CORNER_RADIUS;
    const cornerX = Constants.CARD_WIDTH / 2 - radius;
    const cornerZ = Constants.CARD_HEIGHT / 2 - radius;
    const corners = [
        { x: cornerX, z: cornerZ },
        { x: -cornerX, z: cornerZ },
        { x: -cornerX, z: -cornerZ },
        { x: cornerX, z: -cornerZ },
    ];
    const outline: { x: number; z: number }[] = [];
    corners.forEach((corner, quarter) => {
        for (let step = 0; step <= CORNER_SEGMENTS; step++) {
            const angle = ((quarter + step / CORNER_SEGMENTS) * Math.PI) / 2;
            outline.push({ x: corner.x + radius * Math.cos(angle), z: corner.z + radius * Math.sin(angle) });
        }
    });
    return outline;
}
