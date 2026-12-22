import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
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
    RAIL_HALF_ANGLE,
    RAIL_INNER_RADIUS,
    RAIL_LIP_HEIGHT,
    RAIL_OUTER_RADIUS,
    RAIL_PAD_HEIGHT,
    RAIL_PAD_RADIUS,
    RAIL_STUD_COUNT,
    RAIL_STUD_DIAMETER,
    RAIL_STUD_HALF_ANGLE,
    TABLE_ARC_CENTRE_Z,
} from "../../Constants";
import { Theme } from "../../ui/Theme";
import { buildFeltLegend } from "./FeltLegend";
import { createFeltTexture, feltUvAt } from "./FeltTexture";
import { createChipTrayTexture } from "./ChipTrayTexture";
import { createDiscardTrayTexture } from "./DiscardTrayTexture";
import { createWalnutTexture } from "./WalnutTexture";
import { createArcSweepMesh, createHalfMoonMesh, ProfilePoint } from "./TableGeometry";

const ARC_SEGMENTS = 128;
const PAD_PROFILE_STEPS = 10;
const STUD_FLATNESS = 0.45;
const LID_CLEARANCE = 0.001;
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

interface Slab {
    width: number;
    depth: number;
    height: number;
    x: number;
    z: number;
}

/** The Blackjack table itself, with nothing round it: no room, lamp, camera, cards or deck. */
export class TableModel {
    /** What holds the table up. */
    public readonly posts: Mesh[] = [];
    public readonly meshes: Mesh[] = [];
    private readonly scene: Scene;
    private readonly root: TransformNode;
    private readonly floorY: number;
    private readonly feltMaterial: StandardMaterial;
    private feltTexture: DynamicTexture;
    private spotCount: number;
    private readonly materials: Material[] = [];
    private readonly textures: Texture[] = [];

    /**
     * @param root - The node the table hangs from. The table top is at its height, and the dealer on its -Z side.
     * @param spotCount - How many player spots to paint on the felt.
     * @param floorY - The floor's height, below the table top.
     */
    constructor(root: TransformNode, spotCount: number, floorY: number) {
        this.scene = root.getScene();
        this.root = root;
        this.spotCount = spotCount;
        this.floorY = floorY;
        this.feltTexture = createFeltTexture(this.scene, "feltTexture", buildFeltLegend(), spotCount);
        this.feltMaterial = new StandardMaterial("feltMaterial", this.scene);
        this.createFelt();

        const brassMaterial = this.createBrassMaterial();
        const walnutMaterial = this.createWalnutMaterial();
        this.createRail(walnutMaterial, brassMaterial);
        this.createBase(walnutMaterial, brassMaterial);
        this.createDealerEdge(walnutMaterial);
        this.createChipTray(walnutMaterial);
        this.createDiscardTray(walnutMaterial);
    }

    private createFelt(): void {
        this.textures.push(this.feltTexture);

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
        this.posts.push(post);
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

    public dispose(): void {
        this.meshes.forEach((mesh) => mesh.dispose());
        this.materials.forEach((material) => material.dispose());
        this.textures.forEach((texture) => texture.dispose());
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
