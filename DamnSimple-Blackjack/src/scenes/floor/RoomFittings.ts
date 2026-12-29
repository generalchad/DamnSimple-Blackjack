import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { RoomLook } from "../../casino/floor/CasinoMap";
import type { FloorOutline } from "../../casino/floor/FloorOutline";
import { Theme } from "../../ui/Theme";
import { createCarpetTexture } from "../components/CarpetTexture";
import { createWalnutTexture } from "../components/WalnutTexture";
import { FloorKit, toScene } from "./FloorKit";
import { paintWallpaper, WALLPAPER_SIZE } from "./RoomPictures";
import { ROOM_STYLES, STYLE_PIXELS } from "./RoomStyles";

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

    public walls({ id, look }: Area): WallMaterials {
        const { kit } = this;
        const wallpaper = kit.texture(
            `wallpaper-${look.wallpaper}-${look.wall}-${look.motif}`,
            WALLPAPER_SIZE,
            WALLPAPER_SIZE,
            (ctx) => paintWallpaper(ctx, look),
        );
        wallpaper.uScale = wallpaper.vScale = 1 / WALLPAPER_TILE;
        const { panelling, moulding } = ROOM_STYLES[look.style];
        const rail = moulding === null ? this.brass : kit.material(`moulding-${id}`, { color: moulding, glow: 0.2 });
        return {
            panelling:
                panelling === null
                    ? this.walnut
                    : kit.material(`panelling-${id}`, {
                          texture: this.covering(`panelling-${look.style}`, panelling),
                          glow: 0.16,
                          shine: 0.15,
                      }),
            rail,
            wallpaper: kit.material(`wallpaper-${id}`, { texture: wallpaper, glow: 0.22 }),
            cove: moulding === null ? kit.material(`cove-${id}`, { color: look.neon, glow: 1 }) : rail,
        };
    }

    public carpet({ id, look }: Area): StandardMaterial {
        const { floor } = ROOM_STYLES[look.style];
        return this.kit.material(`carpet-${id}`, {
            color: look.carpetTint,
            texture: floor === null ? this.casinoCarpet : this.covering(`floor-${look.style}`, floor),
            glow: 0.15,
        });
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

    private covering(
        name: string,
        { paint, metres }: { paint: (ctx: CanvasRenderingContext2D) => void; metres: number },
    ): DynamicTexture {
        const texture = this.kit.texture(name, STYLE_PIXELS, STYLE_PIXELS, paint);
        texture.uScale = texture.vScale = 1 / metres;
        return texture;
    }
}
