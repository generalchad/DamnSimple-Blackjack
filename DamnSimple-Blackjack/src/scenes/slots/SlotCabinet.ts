import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { CABINET_HEIGHT } from "../../casino/floor/FloorSurfaces";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { SlotMachine } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { Theme } from "../../ui/Theme";
import { WELCOME_SIGN } from "../../ui/WelcomeSignLayout";
import { FloorKit, SurfaceBatch, toScene } from "../floor/FloorKit";
import { createChasingBulbs } from "../floor/NeonLights";
import { createStationLight } from "../floor/StationLight";
import {
    openingStops,
    paintBelly,
    paintMarquee,
    paintMessage,
    paintReelShade,
    paintSidePanel,
    paintWins,
} from "./CabinetArt";
import {
    BELLY,
    BULB_ROWS,
    CABINET,
    DECK,
    DRUM_RADIUS,
    FrontPanel,
    MARQUEE,
    MESSAGE_STRIP,
    REEL_WINDOW,
    reelOffset,
    SIDE_PANELS,
} from "./CabinetLayout";
import { SlotReels } from "./SlotReels";

const PIXELS_PER_METRE = 1500;
const FRONT = -CABINET.depth / 2;
/** Pictures stand this far off the front, so that they do not flicker against it. */
const PROUD = 0.002;
/** The front of the drum, behind the glass. */
const REEL_FACE = FRONT + 0.03;
const WALL = (CABINET.width - REEL_WINDOW.width) / 2;
const TRIM = 0.014;
/** From one bulb to the next. */
const BULB_PITCH = BULB_ROWS[0].height;
/** How far above and below the window the drum still needs room, behind a front plate this thick. */
const DRUM_ROOM = 0.13;
const PLATE = 0.02;

/** A block by its limits in metres. X runs to the player's right, and Z away from them. */
interface Block {
    readonly x?: number;
    readonly width: number;
    readonly bottom: number;
    readonly top: number;
    readonly front: number;
    readonly back: number;
}

/** A picture that can be painted again. */
interface Screen {
    readonly mesh: Mesh;
    paint(paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): void;
}

/** The slot machine a player sits at. It stands on the kit's own floor, facing a player on its -Z side. */
export class SlotCabinet {
    public readonly reels: SlotReels;
    private readonly wins: Screen;
    private readonly message: Screen;

    constructor(
        private readonly kit: FloorKit,
        private readonly machine: SlotMachine,
        stops: readonly number[] | null,
    ) {
        this.reels = new SlotReels(kit, machine, stops ?? openingStops(machine), REEL_FACE + DRUM_RADIUS);
        const solid = this.buildBody();
        this.buildFrame();
        const glass = FRONT + 0.006;
        this.screen("slotShade", REEL_WINDOW, glass, true).paint(paintReelShade);
        this.wins = this.screen("slotWins", REEL_WINDOW, glass - 0.001, true);
        this.message = this.screen("slotMessage", MESSAGE_STRIP, FRONT - PROUD, false);
        this.showWins(null);
        createStationLight(kit, "slotLight").includedOnlyMeshes = [...solid, ...this.reels.meshes];
    }

    private buildBody(): Mesh[] {
        const { model } = STATION_KINDS[this.machine.id];
        const paint = this.kit.material("slotBody", {
            color: model.type === "slot-machine" ? model.color : Theme.color.signRed,
            // As bright as the fronts of the machines beside it, which glow so that they can be read.
            glow: 0.8,
            shine: 0.3,
        });
        const brass = this.kit.material("slotBrass", { color: Theme.color.brass, glow: 0.15, shine: 0.8 });
        const rimmed = this.kit.material("slotTrim", { color: Theme.color.brass, glow: 0.7, shine: 0.8 });
        const dark = this.kit.material("slotInside", { color: Theme.color.page, glow: 0.5 });
        const { width, bottom, top } = CABINET;
        const back = -FRONT;
        const sill = REEL_WINDOW.y - REEL_WINDOW.height / 2;
        const lintel = REEL_WINDOW.y + REEL_WINDOW.height / 2;
        const wallX = (width - WALL) / 2;
        const rim = 0.02;
        const trimBox = { front: FRONT - 0.012, back: FRONT + 0.01 };
        const { reels } = this.machine;
        return [
            this.block(paint, { width, bottom, top: sill - DRUM_ROOM, front: FRONT, back }),
            this.block(paint, { width, bottom: sill - DRUM_ROOM, top: sill, front: FRONT, back: FRONT + PLATE }),
            this.block(paint, { width, bottom: lintel, top: lintel + DRUM_ROOM, front: FRONT, back: FRONT + PLATE }),
            this.block(paint, { width, bottom: lintel + DRUM_ROOM, top, front: FRONT, back }),
            this.block(paint, { x: -wallX, width: WALL, bottom: sill, top: lintel, front: FRONT, back }),
            this.block(paint, { x: wallX, width: WALL, bottom: sill, top: lintel, front: FRONT, back }),
            this.block(dark, {
                width: REEL_WINDOW.width,
                bottom: sill - DRUM_ROOM,
                top: lintel + DRUM_ROOM,
                front: back - 0.05,
                back,
            }),
            this.block(brass, { width: width + 2 * rim, bottom: 0, top: bottom, front: FRONT - rim, back: back + rim }),
            this.block(brass, {
                width: width + 2 * rim,
                bottom: top,
                top: CABINET_HEIGHT,
                front: FRONT - rim,
                back: back + rim,
            }),
            this.block(brass, { ...DECK, front: FRONT - DECK.depth, back: FRONT }),
            ...[sill - TRIM, lintel].map((y) =>
                this.block(rimmed, { width: REEL_WINDOW.width + 2 * TRIM, bottom: y, top: y + TRIM, ...trimBox }),
            ),
            ...[-1, 1].map((side) =>
                this.block(rimmed, {
                    x: (side * (REEL_WINDOW.width + TRIM)) / 2,
                    width: TRIM,
                    bottom: sill,
                    top: lintel,
                    ...trimBox,
                }),
            ),
            ...reels.slice(1).map((_strip, gap) =>
                this.block(brass, {
                    x: (reelOffset(gap, reels.length) + reelOffset(gap + 1, reels.length)) / 2,
                    width: 0.005,
                    bottom: sill,
                    top: lintel,
                    front: FRONT + 0.008,
                    back: FRONT + 0.02,
                }),
            ),
        ];
    }

    /** The frame's own art, each picture on a surface apart from the reels. */
    private buildFrame(): void {
        const { machine } = this;
        const picture = (name: string, panel: FrontPanel, paint: typeof paintMarquee): void =>
            this.screen(name, panel, FRONT - PROUD, false).paint((ctx, width, height) =>
                paint(ctx, width, height, machine),
            );
        picture("slotMarquee", MARQUEE, paintMarquee);
        SIDE_PANELS.forEach((panel, side) => picture(`slotSide${side}`, panel, paintSidePanel));
        picture("slotBelly", BELLY, paintBelly);

        const rows = new SurfaceBatch();
        for (const { y, width, height } of BULB_ROWS) {
            const z = FRONT - PROUD;
            const [bottom, top] = [y - height / 2, y + height / 2];
            rows.addStrip({ x: -width / 2, z }, { x: width / 2, z }, bottom, top, { x: 0, z: -1 });
        }
        const bulbs = createChasingBulbs(this.kit);
        bulbs.uScale = 1 / (BULB_PITCH * WELCOME_SIGN.marquee.phases);
        this.kit.surface("slotBulbs", rows, this.kit.material("slotBulbs", { texture: bulbs, glow: 1 }));
    }

    private block(material: StandardMaterial, { x = 0, width, bottom, top, front, back }: Block): Mesh {
        const mesh = MeshBuilder.CreateBox(
            "slotBlock",
            { width: toScene(width), height: toScene(top - bottom), depth: toScene(back - front) },
            this.kit.scene,
        );
        mesh.position.set(toScene(x), toScene((bottom + top) / 2), toScene((front + back) / 2));
        return this.kit.place(mesh, material);
    }

    /** @param isClear Whether what is behind shows wherever nothing is painted. */
    private screen(name: string, { x, y, width, height }: FrontPanel, z: number, isClear: boolean): Screen {
        const { kit } = this;
        const [pixelsX, pixelsY] = [width, height].map((metres) => Math.round(metres * PIXELS_PER_METRE));
        const texture: DynamicTexture = kit.texture(name, pixelsX, pixelsY, () => undefined);
        const material = isClear ? kit.lightMaterial(name, texture) : kit.material(name, { texture, glow: 1 });
        const mesh = kit.place(
            MeshBuilder.CreatePlane(name, { width: toScene(width), height: toScene(height) }, kit.scene),
            material,
        );
        mesh.position.set(toScene(x), toScene(y), toScene(z));
        return {
            mesh,
            paint: (paint) => {
                paint(texture.getContext() as unknown as CanvasRenderingContext2D, pixelsX, pixelsY);
                texture.update();
            },
        };
    }

    /** Marks what a spin won, or clears the marks. */
    public showWins(result: SpinResult | null): void {
        const isWin = result !== null && result.payoutCents > 0;
        this.wins.mesh.setEnabled(isWin);
        if (isWin) {
            this.wins.paint((ctx, width, height) => paintWins(ctx, width, height, this.machine, result));
        }
    }

    /** Fades the marks on the winning lines, from 0 for unseen to 1. */
    public setWinStrength(strength: number): void {
        this.wins.mesh.visibility = strength;
    }

    public showMessage(text: string, isWin: boolean): void {
        this.message.paint((ctx, width, height) => paintMessage(ctx, width, height, text, isWin));
    }
}
