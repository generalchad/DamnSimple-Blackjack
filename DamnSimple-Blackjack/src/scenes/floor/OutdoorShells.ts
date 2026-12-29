import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FloorLayout, FloorRoom } from "../../casino/floor/FloorLayout";
import { borderOf, isOutdoors, outerWallPanels } from "../../casino/floor/FloorSurfaces";
import { VIEW_DISTANCE } from "../../casino/floor/FloorView";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { FloorKit, SurfaceBatch, toScene } from "./FloorKit";

/** Nearer than the farthest thing the player's camera draws. */
const SKY_RADIUS = VIEW_DISTANCE - 3;
const SKY_SIZE = { width: 2048, height: 1024 };
const LEAF_TILE = 1.1;
const LAWN_TILE = 2.4;
/** The slats of a fence, from the ground up, as shares of its height. */
const SLATS = [
    [0.08, 0.32],
    [0.4, 0.64],
    [0.72, 1],
];
const FENCE_POST_RADIUS = 0.05;

/** Calls `place` with spots from 0 to 1 that look random but are the same every time, so a reload does not move the stars. */
function scatter(count: number, place: (x: number, y: number, index: number) => void): void {
    const share = (seed: number): number => {
        const value = Math.sin(seed) * 43_758.5453;
        return value - Math.floor(value);
    };
    for (let index = 1; index <= count; index++) {
        place(share(index * 12.9898), share(index * 78.233), index);
    }
}

/** A desert sky just after sunset, with the horizon halfway up and dark ground below it. */
function paintSky(ctx: CanvasRenderingContext2D): void {
    const { width, height } = SKY_SIZE;
    const sky = ctx.createLinearGradient(0, 0, 0, height / 2);
    sky.addColorStop(0, "#0A1430");
    sky.addColorStop(0.6, "#2B2A5E");
    sky.addColorStop(0.88, "#A8456A");
    sky.addColorStop(1, "#F08A4B");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height / 2);
    ctx.fillStyle = "#120E1A";
    ctx.fillRect(0, height / 2, width, height / 2);
    scatter(240, (x, y, index) => {
        ctx.globalAlpha = 0.35 + (index % 5) * 0.13;
        if (index % 24 === 0) {
            paintStarburst(ctx, x * width, y * height * 0.34, 9, 2, 4, Theme.color.bulbLit);
        } else {
            ctx.fillStyle = Theme.color.bulbLit;
            ctx.fillRect(x * width, y * height * 0.38, 2, 2);
        }
    });
    ctx.globalAlpha = 1;
}

/** A mild summer afternoon, with a few clouds and a line of trees along the horizon. */
function paintAfternoon(ctx: CanvasRenderingContext2D): void {
    const { width, height } = SKY_SIZE;
    const horizon = height / 2;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#3F86BF");
    sky.addColorStop(0.7, "#9CC9DF");
    sky.addColorStop(1, "#F6E3B4");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizon);
    ctx.fillStyle = "#FFFFFF";
    scatter(9, (x, y, index) => {
        for (let puff = 0; puff < 7; puff++) {
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            // Clouds stay clear of the seam where the picture meets itself.
            const left = 160 + x * (width - 420);
            const top = (0.35 + y * 0.45) * horizon;
            ctx.ellipse(left + puff * 24, top - ((puff * index) % 4) * 6, 42, 17, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#4C7A4E";
    ctx.fillRect(0, horizon - 6, width, horizon + 6);
    scatter(220, (x, y) => {
        ctx.beginPath();
        ctx.arc(x * width, horizon, 10 + y * 22, Math.PI, 0);
        ctx.fill();
    });
}

/** Grey, so that a room's own colour tints it. */
function paintSpeckles(ctx: CanvasRenderingContext2D, size: number, spot: number, base: string): void {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    scatter(1_600, (x, y, index) => {
        const shade = 110 + (index % 7) * 22;
        ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
        ctx.beginPath();
        ctx.ellipse(x * size, y * size, spot, spot * 0.45, index, 0, Math.PI * 2);
        ctx.fill();
    });
}

/** Draws the rooms without a ceiling, the sky over them, and the buildings as seen from them. */
export class OutdoorShells {
    private readonly leaves: DynamicTexture;
    private readonly lawn: DynamicTexture;

    constructor(
        private readonly kit: FloorKit,
        private readonly layout: FloorLayout,
        private readonly wood: StandardMaterial,
    ) {
        this.leaves = kit.texture("floorLeaves", 512, 512, (ctx) => paintSpeckles(ctx, 512, 15, "#6A6A6A"));
        this.leaves.uScale = this.leaves.vScale = 1 / LEAF_TILE;
        this.lawn = kit.texture("floorLawn", 512, 512, (ctx) => paintSpeckles(ctx, 512, 5, "#9A9A9A"));
        this.lawn.uScale = this.lawn.vScale = 1 / LAWN_TILE;
        this.buildSky();
        this.buildOuterWalls();
    }

    private buildSky(): void {
        const isGarden = this.layout.rooms.some((room) => isOutdoors(room) && room.look.style === "garden");
        const [name, paint] = isGarden ? (["gardenSky", paintAfternoon] as const) : (["floorSky", paintSky] as const);
        const texture = this.kit.texture(name, SKY_SIZE.width, SKY_SIZE.height, paint);
        // A sphere takes its texture upside down.
        texture.vScale = -1;
        const sky = this.kit.place(
            MeshBuilder.CreateSphere(
                "floorSky",
                { diameter: toScene(SKY_RADIUS * 2), segments: 24, sideOrientation: Mesh.BACKSIDE },
                this.kit.scene,
            ),
            this.kit.material("floorSky", { texture, glow: 1 }),
        );
        // It stays round the player, so they never come any nearer to it. Babylon only does that for a mesh on its own.
        sky.parent = null;
        sky.infiniteDistance = true;
        this.kit.own(sky);
    }

    private buildOuterWalls(): void {
        const plaster = this.kit.material("outerWall", { color: Theme.color.signFace, glow: 0.45 });
        const walls = new SurfaceBatch();
        for (const room of this.layout.rooms.filter((candidate) => !isOutdoors(candidate))) {
            outerWallPanels(this.layout, room).forEach((panel) => walls.addPanel(panel));
        }
        this.kit.surface("outerWalls", walls, plaster);
    }

    /** Lays a room's ground and stands its hedge or fence round it. Returns what the room's lamp lights. */
    public build(room: FloorRoom, ground: SurfaceBatch): Mesh[] {
        const { id, look, enclosure, height } = room;
        const { panels, tops, posts } = borderOf(this.layout, room);
        const border = new SurfaceBatch();
        const slats = enclosure === "fence" ? SLATS : [[0, 1]];
        for (const [low, high] of slats) {
            panels.forEach((panel) => border.addPanel(panel, low * height, high * height));
            tops.forEach((corners) => border.addLevel(corners, high * height, 1));
        }
        const borderLook =
            enclosure === "fence"
                ? { color: look.wall, glow: 0.2 }
                : { color: look.wall, texture: this.leaves, glow: 0.2 };
        const meshes = [
            this.kit.surface(
                `lawn-${id}`,
                ground,
                this.kit.material(`lawn-${id}`, { color: look.carpetTint, texture: this.lawn, glow: 0.2 }),
            ),
            this.kit.surface(`border-${id}`, border, this.kit.material(`border-${id}`, borderLook)),
        ];
        if (enclosure !== "fence" || posts.length === 0) {
            return meshes;
        }
        const post = this.kit.place(
            MeshBuilder.CreateCylinder(
                `fencePost-${id}`,
                { diameter: toScene(FENCE_POST_RADIUS * 2), height: toScene(height + 0.06), tessellation: 12 },
                this.kit.scene,
            ),
            this.wood,
        );
        post.position.y = toScene((height + 0.06) / 2);
        post.bakeCurrentTransformIntoVertices();
        this.kit.repeat(post, posts);
        return [...meshes, post];
    }
}
