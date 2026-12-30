import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { FresnelParameters } from "@babylonjs/core/Materials/fresnelParameters";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ENCLOSURE_HEIGHTS, RoomLook } from "../../casino/floor/CasinoMap";
import type { FloorOutline } from "../../casino/floor/FloorOutline";
import { Theme } from "../../ui/Theme";
import { createCarpetTexture } from "../components/CarpetTexture";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FloorKit, toScene } from "./FloorKit";
import { paintWallpaper, WALLPAPER_SIZE } from "./RoomPictures";
import { Covering, ROOM_STYLES, STYLE_PIXELS } from "./RoomStyles";

const CARPET_TILE = 1.7;
const WALLPAPER_TILE = 1.4;
/** How often the ceiling's picture repeats in a metre. */
const CEILING_REPEATS = 0.4;
const WALNUT_TILE = 3;

/** Anywhere on the floor that has a look of its own: a room, or a nook in one. */
export interface Area {
    readonly id: string;
    readonly look: RoomLook;
    readonly outline: FloorOutline;
}

interface Span {
    readonly bottom: number;
    readonly top: number;
}

/** The materials that a wall or divider is made of. */
export interface WallMaterials {
    readonly panelling: StandardMaterial;
    readonly rail: StandardMaterial;
    readonly wallpaper: StandardMaterial;
    readonly cove: StandardMaterial;
}

/** Makes the materials and the lamp of each room and nook from its look. */
export class RoomFittings {
    public readonly walnut: StandardMaterial;
    public readonly brass: StandardMaterial;
    private readonly casinoCarpet: DynamicTexture;

    constructor(private readonly kit: FloorKit) {
        this.casinoCarpet = kit.painted("floorCarpet", () =>
            createCarpetTexture(kit.scene, "floorCarpet", 1 / CARPET_TILE, 1 / CARPET_TILE),
        );
        const grain = kit.painted("floorWalnut", () => createWalnutTexture(kit.scene, "floorWalnut"));
        grain.uScale = 1 / WALNUT_TILE;
        grain.vScale = 2.2;
        this.walnut = kit.material("floorWalnut", { texture: grain, glow: 0.12, shine: 0.25 });
        this.brass = kit.material("floorBrass", { color: Theme.color.brass, glow: 0.18, shine: 0.8 });
    }

    /** @param upper From where to where the walls are papered, in metres. */
    public walls({ id, look }: Area, upper: Span = { bottom: 0, top: ENCLOSURE_HEIGHTS.walls }): WallMaterials {
        const { kit } = this;
        const { panelling, moulding, upperWalls, isMetal } = ROOM_STYLES[look.style];
        const rail = moulding === null ? this.brass : kit.material(`moulding-${id}`, { color: moulding, glow: 0.2 });
        const surface = (name: string, texture: DynamicTexture, glow: number, shine: number): StandardMaterial =>
            isMetal
                ? kit.polished(name, { texture, glow: 0.2, shine: 0.5 })
                : kit.material(name, { texture, glow, shine });
        return {
            panelling:
                panelling === null
                    ? this.walnut
                    : surface(`panelling-${id}`, this.covering(`panelling-${look.style}`, panelling), 0.16, 0.15),
            rail,
            wallpaper: surface(
                `wallpaper-${id}`,
                upperWalls === undefined ? this.wallpaper(look) : this.wholeWall(look, upperWalls, upper),
                0.22,
                0,
            ),
            cove: moulding === null ? kit.material(`cove-${id}`, { color: look.neon, glow: 1 }) : rail,
        };
    }

    private wallpaper(look: RoomLook): DynamicTexture {
        const wallpaper = this.kit.texture(
            `wallpaper-${look.wallpaper}-${look.wall}-${look.motif}`,
            WALLPAPER_SIZE,
            WALLPAPER_SIZE,
            (ctx) => paintWallpaper(ctx, look),
        );
        wallpaper.uScale = wallpaper.vScale = 1 / WALLPAPER_TILE;
        return wallpaper;
    }

    /** A picture that fits once between two heights of a wall. */
    private wholeWall({ style }: RoomLook, { paint, metres }: Covering, { bottom, top }: Span): DynamicTexture {
        const texture = this.kit.texture(`upper-${style}-${top}`, STYLE_PIXELS, STYLE_PIXELS, paint);
        texture.uScale = 1 / metres;
        texture.vScale = 1 / (top - bottom);
        texture.vOffset = -bottom / (top - bottom);
        return texture;
    }

    public carpet({ id, look }: Area): StandardMaterial {
        const { floor, velvet } = ROOM_STYLES[look.style];
        const carpet = this.kit.material(`carpet-${id}`, {
            color: look.carpetTint,
            texture: floor === null ? this.casinoCarpet : this.covering(`floor-${look.style}`, floor),
            glow: 0.15,
        });
        if (velvet !== undefined) {
            const sheen = new FresnelParameters();
            sheen.leftColor = Color3.FromHexString(velvet);
            sheen.rightColor = Color3.White().scale(0.6);
            sheen.bias = 0.12;
            sheen.power = 2.4;
            carpet.emissiveColor = Color3.White().scale(0.45);
            carpet.emissiveFresnelParameters = sheen;
        }
        return carpet;
    }

    public ceiling({ id, look }: Area): StandardMaterial {
        const texture = this.kit.texture(
            `ceiling-${look.style}-${look.ceiling}-${look.ceilingMotif}`,
            STYLE_PIXELS,
            STYLE_PIXELS,
            (ctx) => ROOM_STYLES[look.style].paintCeiling(ctx, look),
        );
        texture.uScale = texture.vScale = CEILING_REPEATS;
        return this.kit.material(`ceiling-${id}`, { texture, glow: 0.7 });
    }

    /** One lamp that lights only what is in its room or nook, so no surface has to add up every lamp in the building. */
    public light({ id, look, outline }: Area, height: number, meshes: Mesh[]): void {
        const { minX, maxX, minZ, maxZ } = outline.bounds;
        const middle = new Vector3(toScene((minX + maxX) / 2), toScene(height), toScene((minZ + maxZ) / 2));
        const light = this.kit.own(new PointLight(`light-${id}`, middle, this.kit.scene));
        light.diffuse = Color3.FromHexString(look.light);
        light.specular = light.diffuse.scale(0.3);
        light.intensity = look.brightness;
        light.range = toScene(Math.max(maxX - minX, maxZ - minZ));
        light.includedOnlyMeshes = meshes;
    }

    private covering(name: string, { paint, metres }: Covering): DynamicTexture {
        const texture = this.kit.texture(name, STYLE_PIXELS, STYLE_PIXELS, paint);
        texture.uScale = texture.vScale = 1 / metres;
        return texture;
    }
}
