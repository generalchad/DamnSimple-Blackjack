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
import {
    CHIP_TRAY_DEPTH,
    CHIP_TRAY_HEIGHT,
    CHIP_TRAY_WIDTH,
    CHIP_TRAY_Z,
    Constants,
    DEALER_EDGE_DEPTH,
    DEALER_EDGE_HEIGHT,
    DEALER_EDGE_Z,
    DISCARD_TRAY_DEPTH,
    DISCARD_TRAY_HEIGHT,
    DISCARD_TRAY_WIDTH,
    FLOOR_Y,
    RAIL_HALF_ANGLE,
    RAIL_INNER_RADIUS,
    RAIL_LIP_HEIGHT,
    RAIL_OUTER_RADIUS,
    RAIL_PAD_HEIGHT,
    RAIL_PAD_RADIUS,
    RAIL_STUD_COUNT,
    RAIL_STUD_DIAMETER,
    RAIL_STUD_HALF_ANGLE,
    SPOT_COUNT,
    TABLE_ARC_CENTRE_Z,
} from "../../Constants";
import { Theme } from "../../ui/Theme";
import { Logger } from "../../utils/Logger";
import { buildFeltLegend } from "./FeltLegend";
import { createFeltTexture, feltUvAt } from "./FeltTexture";
import { createChipTrayTexture } from "./ChipTrayTexture";
import { createCarpetTexture } from "./CarpetTexture";
import { createDiscardTrayTexture } from "./DiscardTrayTexture";
import { createWalnutTexture } from "./WalnutTexture";
import { CENTRE_SEAT_SLOT } from "./SeatArcLayout";
import { seatCamera } from "./SeatCamera";
import { DeckVisual } from "./DeckVisual";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import { createArcSweepMesh, createHalfMoonMesh, ProfilePoint } from "./TableGeometry";

const CAMERA_HEIGHT = 15;
/** Wide enough to show the dealer's chip rack at the top and the armrest's curve at the bottom. */
const CAMERA_FOV = 0.46;
const ARC_SEGMENTS = 128;
const PAD_PROFILE_STEPS = 10;
const STUD_FLATNESS = 0.45;
const LID_CLEARANCE = 0.001;
/** World units covered by one repeat of the carpet pattern. */
const CARPET_TILE = 3.2;
// End seats see beyond the old carpet. Whole tiles on both sides keep Solo aligned.
const FLOOR_WIDTH = 48 + 16 * CARPET_TILE;
const FLOOR_DEPTH = 28 + 16 * CARPET_TILE;
const TABLE_SHADOW_REACH = 1.1;
const TABLE_SHADOW_INSET = 0.2;
/** The skirt stands back from the rail, which hides it from every playing camera. */
const SKIRT_RADIUS = RAIL_OUTER_RADIUS - 0.25;
const SKIRT_BACK_Z = DEALER_EDGE_Z - 0.1;
const SKIRT_BACK_DEPTH = 0.1;
/** How much of the way down to the floor the skirt reaches. */
const SKIRT_SHARE = 0.28;
const PEDESTAL_X = 3.3;
const PEDESTAL_Z = -0.2;
const PEDESTAL_FLARE_RADIUS = 1.5;
const PEDESTAL_WAIST_RADIUS = 0.6;
/** How far down a pedestal its waist is, from 0 to 1. */
const PEDESTAL_WAIST_AT = 0.6;
const PEDESTAL_PROFILE_STEPS = 16;
const POST_SEGMENTS = 40;
const FOOT_RADIUS = 1.7;
const FOOT_HEIGHT = 0.35;
const LAMP_CONE_ANGLE = 1.45;
const LAMP_FALLOFF_EXPONENT = 5;

interface Slab {
    width: number;
    depth: number;
    height: number;
    x: number;
    z: number;
}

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
    private spotCount: number;
    private feltMaterial!: StandardMaterial;
    private feltTexture!: DynamicTexture;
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
     * @param floorY - The floor's height, below the table top.
     */
    constructor(
        root: TransformNode,
        getCardsRemaining: () => number,
        spotCount: number = SPOT_COUNT,
        floorY: number = FLOOR_Y,
    ) {
        const scene = root.getScene();
        this.scene = scene;
        this.root = root;
        this.floorY = floorY;
        this.spotCount = spotCount;
        Logger.debug("[TableEnv] Constructor called.");
        const page = Color3.FromHexString(Theme.color.page);
        this.scene.clearColor = new Color4(page.r, page.g, page.b, 1);

        this.camera = new UniversalCamera("camera", new Vector3(0, CAMERA_HEIGHT, 0), this.scene);
        this.camera.parent = root;
        this.showSoloView();
        scene.getEngine().onResizeObservable.add(this.onResize);
        this.setupLighting();
        this.createTable();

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
        this.lights.forEach((light) => (light.parent = this.root));
        Logger.debug("[TableEnv] Lighting setup.");
    }

    private createTable(): void {
        this.createFloor();
        this.createFelt();

        const brassMaterial = this.createBrassMaterial();
        const walnutMaterial = this.createWalnutMaterial();

        this.createRail(walnutMaterial, brassMaterial);
        this.createBase(walnutMaterial, brassMaterial);
        this.createDealerEdge(walnutMaterial);
        this.createChipTray(walnutMaterial);
        this.createDiscardTray(walnutMaterial);
        Logger.debug("[TableEnv] Table created.");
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

    private createFelt(): void {
        this.feltTexture = createFeltTexture(this.scene, "feltTexture", buildFeltLegend(), this.spotCount);
        this.textures.push(this.feltTexture);

        this.feltMaterial = new StandardMaterial("feltMaterial", this.scene);
        this.feltMaterial.diffuseTexture = this.feltTexture;
        this.feltMaterial.specularColor = Color3.FromHexString(Theme.color.felt).scale(0.12);
        this.feltMaterial.specularPower = 24;
        this.materials.push(this.feltMaterial);

        // The felt runs under the walnut lip, so no gap shows where they meet.
        const felt = this.trackMesh(
            createHalfMoonMesh("felt", RAIL_PAD_RADIUS, RAIL_HALF_ANGLE, ARC_SEGMENTS, feltUvAt, this.scene),
        );
        felt.material = this.feltMaterial;
    }

    /** Repaints the felt with this many player spots; does nothing when the count is unchanged. */
    public setSpotCount(spotCount: number): void {
        if (spotCount === this.spotCount) {
            return;
        }

        const oldTexture = this.feltTexture;
        this.spotCount = spotCount;
        this.feltTexture = createFeltTexture(this.scene, "feltTexture", buildFeltLegend(), spotCount);
        this.feltMaterial.diffuseTexture = this.feltTexture;
        this.textures[this.textures.indexOf(oldTexture)] = this.feltTexture;
        oldTexture.dispose();
    }

    private createBrassMaterial(): StandardMaterial {
        const brass = Color3.FromHexString(Theme.color.brass);
        const material = new StandardMaterial("brassMaterial", this.scene);
        material.diffuseColor = brass;
        material.specularColor = brass;
        material.specularPower = 64;
        material.emissiveColor = brass.scale(0.06);
        this.materials.push(material);
        return material;
    }

    private createWalnutMaterial(): StandardMaterial {
        const walnut = Color3.FromHexString(Theme.color.walnut);
        const dark = Color3.FromHexString(Theme.color.walnutDark);
        const grain = createWalnutTexture(this.scene, "walnutTexture");
        this.textures.push(grain);
        const material = new StandardMaterial("walnutMaterial", this.scene);
        material.diffuseTexture = grain;
        material.specularColor = walnut.scale(0.6);
        material.specularPower = 40;
        material.emissiveColor = dark.scale(0.12);
        this.materials.push(material);
        return material;
    }

    /**
     * The armrest: a low walnut lip at the felt's edge, then a rounded pad of black leather
     * held down by a row of brass upholstery nails.
     */
    private createRail(walnutMaterial: StandardMaterial, brassMaterial: StandardMaterial): void {
        const leather = Color3.FromHexString(Theme.color.rail);
        const leatherMaterial = new StandardMaterial("railMaterial", this.scene);
        leatherMaterial.diffuseColor = leather;
        leatherMaterial.specularColor = Color3.FromHexString(Theme.color.railHighlight).scale(1.6);
        leatherMaterial.specularPower = 20;
        leatherMaterial.emissiveColor = leather.scale(0.25);
        this.materials.push(leatherMaterial);

        const lip = this.trackMesh(
            createArcSweepMesh(
                "railLip",
                [
                    { radius: RAIL_INNER_RADIUS, height: 0 },
                    { radius: RAIL_INNER_RADIUS + 0.02, height: RAIL_LIP_HEIGHT },
                    { radius: RAIL_PAD_RADIUS, height: RAIL_LIP_HEIGHT },
                ],
                RAIL_HALF_ANGLE,
                ARC_SEGMENTS,
                this.scene,
            ),
        );
        lip.material = walnutMaterial;

        const pad = this.trackMesh(
            createArcSweepMesh("rail", paddedProfile(), RAIL_HALF_ANGLE, ARC_SEGMENTS, this.scene, true),
        );
        pad.material = leatherMaterial;

        const studRadius = (RAIL_INNER_RADIUS + RAIL_PAD_RADIUS) / 2;
        for (let i = 0; i < RAIL_STUD_COUNT; i++) {
            const progress = i / (RAIL_STUD_COUNT - 1);
            const angle = -RAIL_STUD_HALF_ANGLE + 2 * RAIL_STUD_HALF_ANGLE * progress;
            const stud = this.trackMesh(
                MeshBuilder.CreateSphere(`railStud${i}`, { diameter: RAIL_STUD_DIAMETER, segments: 8 }, this.scene),
            );
            stud.position.x = studRadius * Math.sin(angle);
            stud.position.y = RAIL_LIP_HEIGHT;
            stud.position.z = TABLE_ARC_CENTRE_Z + studRadius * Math.cos(angle);
            stud.scaling.y = STUD_FLATNESS;
            stud.material = brassMaterial;
            stud.isPickable = false;
        }
    }

    /**
     * What holds the table up: a walnut skirt under the rail, and two turned pedestals on brass feet.
     * Players at the table look down on it and see none of this; on the casino floor they walk up to it.
     */
    private createBase(walnutMaterial: StandardMaterial, brassMaterial: StandardMaterial): void {
        const skirtBottom = this.floorY * SKIRT_SHARE;
        const skirt = this.trackMesh(
            createArcSweepMesh(
                "tableSkirt",
                [
                    { radius: SKIRT_RADIUS, height: 0 },
                    { radius: SKIRT_RADIUS, height: skirtBottom },
                ],
                Math.acos((SKIRT_BACK_Z - TABLE_ARC_CENTRE_Z) / SKIRT_RADIUS),
                ARC_SEGMENTS,
                this.scene,
            ),
        );
        skirt.material = walnutMaterial;

        const back = this.trackMesh(
            MeshBuilder.CreateBox(
                "tableSkirtBack",
                {
                    width: 2 * Math.sqrt(SKIRT_RADIUS ** 2 - (SKIRT_BACK_Z - TABLE_ARC_CENTRE_Z) ** 2),
                    height: -skirtBottom,
                    depth: SKIRT_BACK_DEPTH,
                },
                this.scene,
            ),
        );
        back.position.set(0, skirtBottom / 2, SKIRT_BACK_Z + SKIRT_BACK_DEPTH / 2);
        back.material = walnutMaterial;
        back.isPickable = false;

        for (const side of [-1, 1]) {
            const x = side * PEDESTAL_X;
            this.createTurnedPost(`pedestal${side}`, pedestalProfile(skirtBottom, this.floorY), x, walnutMaterial);
            this.createTurnedPost(`pedestalFoot${side}`, footProfile(this.floorY), x, brassMaterial);
        }
    }

    /** A round post, its cross-section turned a full circle about a spot under the table. */
    private createTurnedPost(name: string, profile: ProfilePoint[], x: number, material: StandardMaterial): void {
        const post = this.trackMesh(createArcSweepMesh(name, profile, Math.PI, POST_SEGMENTS, this.scene));
        post.position.set(x, 0, PEDESTAL_Z - TABLE_ARC_CENTRE_Z);
        post.material = material;
        // Nothing here casts real shadows, so the lamp would shine on it through the table top.
        this.lamp.excludedMeshes.push(post);
    }

    private createDealerEdge(walnutMaterial: StandardMaterial): void {
        const edge = this.trackMesh(
            MeshBuilder.CreateBox(
                "dealerEdge",
                { width: RAIL_OUTER_RADIUS * 2, height: DEALER_EDGE_HEIGHT, depth: DEALER_EDGE_DEPTH },
                this.scene,
            ),
        );
        edge.position.y = DEALER_EDGE_HEIGHT / 2;
        edge.position.z = DEALER_EDGE_Z;
        edge.material = walnutMaterial;
        edge.isPickable = false;
    }

    private createChipTray(walnutMaterial: StandardMaterial): void {
        const texture = createChipTrayTexture(this.scene, "chipTrayTexture");
        this.createTexturedSlab("chipTray", texture, walnutMaterial, {
            width: CHIP_TRAY_WIDTH,
            depth: CHIP_TRAY_DEPTH,
            height: CHIP_TRAY_HEIGHT,
            x: 0,
            z: CHIP_TRAY_Z,
        });
    }

    private createDiscardTray(walnutMaterial: StandardMaterial): void {
        const texture = createDiscardTrayTexture(this.scene, "discardTrayTexture");
        this.createTexturedSlab("discardTray", texture, walnutMaterial, {
            width: DISCARD_TRAY_WIDTH,
            depth: DISCARD_TRAY_DEPTH,
            height: DISCARD_TRAY_HEIGHT,
            x: -Constants.DECK_POSITION_X,
            z: Constants.DECK_POSITION_Z,
        });
    }

    /** A box in the side material with a painted lid, which is all the top-down camera sees of it. */
    private createTexturedSlab(name: string, lid: DynamicTexture, sideMaterial: StandardMaterial, slab: Slab): void {
        this.textures.push(lid);
        const base = this.trackMesh(
            MeshBuilder.CreateBox(name, { width: slab.width, height: slab.height, depth: slab.depth }, this.scene),
        );
        base.position.set(slab.x, slab.height / 2, slab.z);
        base.material = sideMaterial;
        base.isPickable = false;

        const lidMaterial = new StandardMaterial(`${name}LidMaterial`, this.scene);
        lidMaterial.diffuseTexture = lid;
        lidMaterial.specularColor = Color3.FromHexString(Theme.color.lamp).scale(0.08);
        this.materials.push(lidMaterial);

        const top = this.trackMesh(
            MeshBuilder.CreateGround(`${name}Lid`, { width: slab.width, height: slab.depth }, this.scene),
        );
        top.position.set(slab.x, slab.height + LID_CLEARANCE, slab.z);
        top.material = lidMaterial;
        top.isPickable = false;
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
        this.meshes.forEach((mesh) => mesh.dispose());
        this.materials.forEach((material) => material.dispose());
        this.textures.forEach((texture) => texture.dispose());
        this.lights.forEach((light) => light.dispose());
        this.camera.dispose();
        Logger.debug("[TableEnv] Disposed.");
    }
}

/**
 * The pad's cross-section: it rises from the walnut lip, swells to a rounded crown and drops
 * to the floor side, like stuffed leather.
 */
function paddedProfile(): ProfilePoint[] {
    const width = RAIL_OUTER_RADIUS - RAIL_PAD_RADIUS;
    const points: ProfilePoint[] = [{ radius: RAIL_PAD_RADIUS, height: RAIL_LIP_HEIGHT }];
    for (let step = 0; step <= PAD_PROFILE_STEPS; step++) {
        const t = step / PAD_PROFILE_STEPS;
        const crown = Math.pow(Math.sin(Math.PI * t), 0.55);
        points.push({
            radius: RAIL_PAD_RADIUS + width * t,
            height: RAIL_LIP_HEIGHT + (RAIL_PAD_HEIGHT - RAIL_LIP_HEIGHT) * crown,
        });
    }
    points.push({ radius: RAIL_OUTER_RADIUS, height: 0 });
    return points;
}

/** A pedestal from the skirt down to its foot: wide where it carries the table, narrow at the waist. */
function pedestalProfile(top: number, floorY: number): ProfilePoint[] {
    return Array.from({ length: PEDESTAL_PROFILE_STEPS + 1 }, (_, step) => {
        const t = step / PEDESTAL_PROFILE_STEPS;
        const flare = Math.pow(Math.abs(t - PEDESTAL_WAIST_AT) / Math.max(PEDESTAL_WAIST_AT, 1 - PEDESTAL_WAIST_AT), 2);
        return {
            radius: PEDESTAL_WAIST_RADIUS + (PEDESTAL_FLARE_RADIUS - PEDESTAL_WAIST_RADIUS) * flare,
            height: top + (floorY - top) * t,
        };
    });
}

/** A low brass dome on the floor. */
function footProfile(floorY: number): ProfilePoint[] {
    return Array.from({ length: PEDESTAL_PROFILE_STEPS + 1 }, (_, step) => {
        const angle = (Math.PI / 2) * (step / PEDESTAL_PROFILE_STEPS);
        return { radius: FOOT_RADIUS * Math.sin(angle), height: floorY + FOOT_HEIGHT * Math.cos(angle) };
    });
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
