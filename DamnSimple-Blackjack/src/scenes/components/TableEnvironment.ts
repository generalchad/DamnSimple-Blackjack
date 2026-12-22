import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Light } from "@babylonjs/core/Lights/light";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Constants, FLOOR_Y, RAIL_HALF_ANGLE, RAIL_OUTER_RADIUS, SPOT_COUNT } from "../../Constants";
import { Theme } from "../../ui/Theme";
import { Logger } from "../../utils/Logger";
import { createCarpetTexture } from "./CarpetTexture";
import { CENTRE_SEAT_SLOT } from "./SeatArcLayout";
import { seatCamera } from "./SeatCamera";
import { DeckVisual } from "./DeckVisual";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { createArcSweepMesh, createHalfMoonMesh } from "./TableGeometry";
import { TableModel } from "./TableModel";
import { FLOOR_LAYER } from "../SceneLayers";

const CAMERA_HEIGHT = 15;
/** Wide enough to show the dealer's chip rack at the top and the armrest's curve at the bottom. */
const CAMERA_FOV = 0.46;
const ARC_SEGMENTS = 128;
/** World units covered by one repeat of the carpet pattern. */
const CARPET_TILE = 3.2;
// End seats see beyond the old carpet. Whole tiles on both sides keep Solo aligned.
const FLOOR_WIDTH = 48 + 16 * CARPET_TILE;
const FLOOR_DEPTH = 28 + 16 * CARPET_TILE;
const TABLE_SHADOW_REACH = 1.1;
const TABLE_SHADOW_INSET = 0.2;
const LAMP_CONE_ANGLE = 1.45;
const LAMP_FALLOFF_EXPONENT = 5;

export class TableEnvironment {
    private readonly scene: Scene;
    private readonly root: TransformNode;
    private readonly floorY: number;
    private readonly deckVisual: DeckVisual;
    private readonly camera: UniversalCamera;
    private lamp!: SpotLight;
    private seatIndex: number | null = null;
    private readonly onResize = (): void => {
        if (this.seatIndex !== null) {
            this.frameSeat(this.seatIndex);
        }
    };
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
        this.camera.layerMask |= FLOOR_LAYER;
        this.showSoloView();
        scene.getEngine().onResizeObservable.add(this.onResize);
        this.setupLighting();
        if (casinoFloorY === undefined) {
            this.createFloor();
        }
        this.table = new TableModel(root, spotCount, this.floorY);
        // Nothing here casts real shadows, so the lamp would shine on the posts through the table top.
        this.lamp.excludedMeshes.push(...this.table.posts);

        const deckPosition = new Vector3(Constants.DECK_POSITION_X, 0, Constants.DECK_POSITION_Z);
        this.deckVisual = new DeckVisual(root, deckPosition, getCardsRemaining);
        Logger.debug("[TableEnv] Constructor finished.");
    }

    public showSoloView(): void {
        this.seatIndex = null;
        this.camera.unfreezeProjectionMatrix();
        this.camera.position.set(0, CAMERA_HEIGHT, 0);
        this.camera.setTarget(Vector3.Zero());
        this.camera.fov = CAMERA_FOV;
        this.camera.getProjectionMatrix(true);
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
        const next = seatIndex !== null && seatIndex >= 0 && seatIndex < maxSeats ? seatIndex : CENTRE_SEAT_SLOT;
        if (this.seatIndex !== next) {
            this.seatIndex = next;
            this.frameSeat(next);
        }
    }

    private frameSeat(seatIndex: number): void {
        const camera = this.camera;
        const aspect = this.scene.getEngine().getAspectRatio(camera);
        if (!Number.isFinite(aspect) || aspect <= 0) {
            return;
        }
        const { eye, target, fov, offsetX, offsetY } = seatCamera(seatIndex, aspect);
        camera.position.copyFromFloats(eye.x, eye.y, eye.z);
        camera.setTarget(new Vector3(target.x, target.y, target.z));
        camera.fov = fov;
        camera.unfreezeProjectionMatrix();
        const projection = camera.getProjectionMatrix(true);
        // Perspective division turns this Z coefficient into a constant screen offset.
        projection.setRowFromFloats(2, offsetX, offsetY, projection.m[10], projection.m[11]);
        camera.freezeProjectionMatrix(projection);
    }

    /**
     * Lights the room dimly and hangs one warm lamp over the felt, so the table sits in a pool
     * of light and the carpet falls away into shadow.
     */
    private setupLighting(): void {
        const ambientLight = new HemisphericLight("ambientLight", new Vector3(0, 1, 0), this.scene);
        ambientLight.intensity = 0.32;
        ambientLight.diffuse = Color3.FromHexString(Theme.color.text);
        ambientLight.specular = Color3.Black();
        ambientLight.groundColor = Color3.FromHexString(Theme.color.walnutDark).scale(0.35);
        this.lights.push(ambientLight);

        const lamp = new SpotLight(
            "tableLamp",
            new Vector3(0, 11, 0.4),
            new Vector3(0, -1, 0),
            LAMP_CONE_ANGLE,
            LAMP_FALLOFF_EXPONENT,
            this.scene,
        );
        lamp.intensity = 1.3;
        lamp.diffuse = Color3.FromHexString(Theme.color.lamp);
        lamp.specular = Color3.FromHexString(Theme.color.lamp).scale(0.35);
        this.lamp = lamp;
        this.lights.push(lamp);
        for (const light of this.lights) {
            light.parent = this.root;
            light.excludeWithLayerMask = FLOOR_LAYER;
        }
        Logger.debug("[TableEnv] Lighting setup.");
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
        this.scene.getEngine().onResizeObservable.removeCallback(this.onResize);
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
