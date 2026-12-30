import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Light } from "@babylonjs/core/Lights/light";
import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Constants, FLOOR_Y, RAIL_HALF_ANGLE, RAIL_OUTER_RADIUS, SPOT_COUNT } from "../../Constants";
import { Theme } from "../../ui/Theme";
import { Logger } from "../../utils/Logger";
import { VIEW_DISTANCE } from "../../casino/floor/FloorView";
import { createCarpetTexture } from "./CarpetTexture";
import { CENTRE_SEAT_SLOT } from "./SeatArcLayout";
import { NEAREST_VIEW } from "./FeltView";
import { seatCamera } from "./SeatCamera";
import { DeckVisual } from "./DeckVisual";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { createArcSweepMesh, createHalfMoonMesh } from "./TableGeometry";
import { createTableLights } from "./TableLights";
import { TableModel } from "./TableModel";
import { toScene } from "../floor/FloorKit";
import { FLOOR_LAYER } from "../SceneLayers";
import type { BlackjackSeats } from "../seats/BlackjackSeats";
import { lookFrom, NO_SHIFT, Sight } from "../seats/Sight";
import { showSight } from "../seats/TableEyes";

const CAMERA_HEIGHT = 15;
/** Wide enough to show the dealer's chip rack at the top and the armrest's curve at the bottom. */
const CAMERA_FOV = 0.46;
const FROM_ABOVE: Sight = {
    eye: { x: 0, y: CAMERA_HEIGHT, z: 0 },
    yaw: Math.PI,
    pitch: Math.PI / 2,
    fieldOfView: CAMERA_FOV,
    shift: NO_SHIFT,
};
/** The longest moment to show in one frame, in seconds. */
const LONGEST_FRAME = 0.1;
const ARC_SEGMENTS = 128;
/** World units covered by one repeat of the carpet pattern. */
const CARPET_TILE = 3.2;
// End seats see beyond the old carpet. Whole tiles on both sides keep Solo aligned.
const FLOOR_WIDTH = 48 + 16 * CARPET_TILE;
const FLOOR_DEPTH = 28 + 16 * CARPET_TILE;
const TABLE_SHADOW_REACH = 1.1;
const TABLE_SHADOW_INSET = 0.2;

export class TableEnvironment {
    private readonly scene: Scene;
    private readonly root: TransformNode;
    private readonly floorY: number;
    private readonly deckVisual: DeckVisual;
    private readonly camera: UniversalCamera;
    /** Whose view from above to show. Null looks straight down at the whole table. */
    private seatIndex: number | null = null;
    private seats: BlackjackSeats | null = null;
    private readonly frameObserver: Observer<Scene>;
    private readonly table: TableModel;
    private readonly meshes: Mesh[] = [];
    private readonly materials: Material[] = [];
    private readonly textures: Texture[] = [];
    private readonly lights: Light[] = [];

    /**
     * Constructs a new TableEnvironment.
     * Initializes the scene, sets up the camera and lighting, and builds the table and the deck.
     *
     * @param root - The node the table hangs from. The table top is at its height, and the dealer on its -Z side.
     * @param getCardsRemaining - How many cards the shoe holds now; the deck is drawn that tall.
     * @param spotCount - How many player spots to paint on the felt; defaults to the solo table's seven.
     * @param casinoFloorY - The height of the casino floor it stands on, below the table top. Without it the
     * table is in a dark room of its own.
     */
    constructor(
        root: TransformNode,
        getCardsRemaining: () => number,
        spotCount: number = SPOT_COUNT,
        casinoFloorY?: number,
    ) {
        const scene = root.getScene();
        this.scene = scene;
        this.root = root;
        this.floorY = casinoFloorY ?? FLOOR_Y;
        Logger.debug("[TableEnv] Constructor called.");
        const page = Color3.FromHexString(Theme.color.page);
        this.scene.clearColor = new Color4(page.r, page.g, page.b, 1);

        this.camera = new UniversalCamera("camera", new Vector3(0, CAMERA_HEIGHT, 0), this.scene);
        this.camera.parent = root;
        this.camera.minZ = toScene(NEAREST_VIEW);
        this.camera.maxZ = toScene(VIEW_DISTANCE);
        this.camera.layerMask |= FLOOR_LAYER;
        this.look(0);
        this.frameObserver = scene.onBeforeRenderObservable.add(() => {
            this.look(Math.min(scene.getEngine().getDeltaTime() / 1000, LONGEST_FRAME));
        });
        const { ambient, lamp } = createTableLights(root);
        this.lights.push(ambient, lamp);
        if (casinoFloorY === undefined) {
            this.createFloor();
        }
        this.table = new TableModel(root, spotCount, this.floorY);
        // Nothing here casts real shadows, so the lamp would shine on the posts through the table top.
        lamp.excludedMeshes.push(...this.table.posts);

        const deckPosition = new Vector3(Constants.DECK_POSITION_X, 0, Constants.DECK_POSITION_Z);
        this.deckVisual = new DeckVisual(root, deckPosition, getCardsRemaining);
        Logger.debug("[TableEnv] Constructor finished.");
    }

    public showSoloView(): void {
        this.seatIndex = null;
        this.look(0);
    }

    /** Lets the player see the table from their seat, with everybody who sits at it. */
    public useSeats(seats: BlackjackSeats): void {
        this.seats = seats;
        this.look(0);
    }

    public getCamera(): UniversalCamera {
        return this.camera;
    }

    public setSpotCount(spotCount: number): void {
        this.table.setSpotCount(spotCount);
    }

    public showSeatView(maxSeats: number, seatIndex: number | null): void {
        this.setSpotCount(maxSeats);
        // The public snapshot can arrive before the private seat assignment.
        this.seatIndex = seatIndex !== null && seatIndex >= 0 && seatIndex < maxSeats ? seatIndex : CENTRE_SEAT_SLOT;
        this.look(0);
    }

    /** Points the camera again, because the window may have another shape and the player may have turned their head. */
    private look(seconds: number): void {
        const aspect = this.scene.getEngine().getAspectRatio(this.camera);
        if (!Number.isFinite(aspect) || aspect <= 0) {
            return;
        }
        const above = this.sightFromAbove(aspect);
        if (this.seats === null) {
            showSight(this.camera, above);
        } else {
            this.seats.step(seconds, above, aspect);
        }
    }

    private sightFromAbove(aspect: number): Sight {
        if (this.seatIndex === null) {
            return FROM_ABOVE;
        }
        const { eye, target, fov, offsetX, offsetY } = seatCamera(this.seatIndex, aspect);
        return lookFrom(eye, target, fov, { right: offsetX, up: offsetY });
    }

    private createFloor(): void {
        const carpet = createCarpetTexture(
            this.scene,
            "carpetTexture",
            FLOOR_WIDTH / CARPET_TILE,
            FLOOR_DEPTH / CARPET_TILE,
        );
        this.textures.push(carpet);
        const carpetMaterial = new StandardMaterial("carpetMaterial", this.scene);
        carpetMaterial.diffuseTexture = carpet;
        carpetMaterial.specularColor = Color3.Black();
        this.materials.push(carpetMaterial);

        const floor = this.trackMesh(
            MeshBuilder.CreateGround("floor", { width: FLOOR_WIDTH, height: FLOOR_DEPTH }, this.scene),
        );
        floor.position.y = this.floorY;
        floor.material = carpetMaterial;
        floor.isPickable = false;

        const shadowTexture = createRadialFadeTexture(this.scene, "tableShadowTexture");
        this.textures.push(shadowTexture);
        const shadowMaterial = new StandardMaterial("tableShadowMaterial", this.scene);
        shadowMaterial.diffuseColor = Color3.Black();
        shadowMaterial.specularColor = Color3.Black();
        shadowMaterial.opacityTexture = shadowTexture;
        this.materials.push(shadowMaterial);

        const shadowHeight = this.floorY + 0.01;
        const shadow = this.trackMesh(
            createArcSweepMesh(
                "tableShadow",
                [
                    { radius: RAIL_OUTER_RADIUS - TABLE_SHADOW_INSET, height: shadowHeight },
                    { radius: RAIL_OUTER_RADIUS + TABLE_SHADOW_REACH, height: shadowHeight },
                ],
                RAIL_HALF_ANGLE,
                ARC_SEGMENTS,
                this.scene,
            ),
        );
        shadow.material = shadowMaterial;
        shadow.alphaIndex = SURFACE_DRAW_ORDER;

        // Every point takes the texture's opaque edge, so the carpet under the table is evenly dark.
        const underTable = this.trackMesh(
            createHalfMoonMesh(
                "underTableShadow",
                RAIL_OUTER_RADIUS - TABLE_SHADOW_INSET,
                RAIL_HALF_ANGLE,
                ARC_SEGMENTS,
                () => [0.5, 0],
                this.scene,
            ),
        );
        underTable.position.y = shadowHeight;
        underTable.material = shadowMaterial;
        underTable.alphaIndex = SURFACE_DRAW_ORDER;
    }

    private trackMesh<T extends Mesh>(mesh: T): T {
        mesh.parent = this.root;
        this.meshes.push(mesh);
        return mesh;
    }

    /**
     * Retrieves the current Babylon.js scene instance.
     *
     * @returns {Scene} The scene associated with the table environment.
     */
    public getScene(): Scene {
        return this.scene;
    }

    /**
     * Disposes all meshes, materials, textures, lights, and the deck.
     * Called by GameScene when it needs to dispose its resources.
     */
    public dispose(): void {
        Logger.debug("[TableEnv] Disposing TableEnvironment elements");
        this.scene.onBeforeRenderObservable.remove(this.frameObserver);
        this.deckVisual.dispose();
        this.table.dispose();
        this.meshes.forEach((mesh) => mesh.dispose());
        this.materials.forEach((material) => material.dispose());
        this.textures.forEach((texture) => texture.dispose());
        this.lights.forEach((light) => light.dispose());
        this.camera.dispose();
        Logger.debug("[TableEnv] Disposed.");
    }
}

/** Opaque along V = 0 and fading to clear at V = 1, for a soft shadow cast outward. */
function createRadialFadeTexture(scene: Scene, name: string): DynamicTexture {
    const height = 64;
    const texture = new DynamicTexture(name, { width: 4, height }, scene, false);
    // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0.85)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 4, height);
    texture.hasAlpha = true;
    texture.getAlphaFromRGB = false;
    texture.update(false);
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    return texture;
}
