import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { CABINET_HEIGHT } from "../../casino/floor/FloorSurfaces";
import type { SlotMachine } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createStationLight } from "../floor/StationLight";
import { buildBlock, buildScreen, Screen } from "../slots/CabinetBlock";
import { CABINET, CONSOLE, CONSOLE_LENGTH, FRONT, onConsole, OUT_OF_CONSOLE } from "../slots/CabinetLayout";
import { buildConsole } from "../slots/CabinetShell";
import { SlotLamps } from "../slots/SlotLamps";
import {
    openingTouchStops,
    paintBanner,
    paintMeters,
    paintSpinButton,
    paintSplash,
    paintTouchBelly,
    paintTouchConsole,
    paintTouchLine,
    paintTouchScreen,
    TOUCH_BELLY,
} from "./TouchArt";
import { TouchCoins } from "./TouchCoins";
import { BANNER, METERS, REELS, SCREEN, SPIN_BUTTON, spinButtonTop, TOUCH_EDGE, TOUCH_LAMPS } from "./TouchLayout";
import { TouchReels } from "./TouchReels";

const PIXELS_PER_METRE = 1500;
/** Each picture stands a little in front of the one behind it. */
const LAYER = 0.0015;
const BUTTON_PIXELS = 1000;
/** Lines that won light up one after another, each for this long, in seconds. */
const LINE_SECONDS = 0.75;

/** What the counters on the screen show. */
export interface TouchMeters {
    readonly bet: string;
    readonly win: string;
    readonly message: string;
}

/** The touch screen machine that a player sits at: one tall screen, and one real button. */
export class TouchCabinet {
    public readonly reels: TouchReels;
    public readonly coins: TouchCoins;
    public readonly lamps: SlotLamps;
    private readonly banner: Screen;
    private readonly meters: Screen;
    private readonly lines: Screen;
    private readonly splash: Screen;
    private readonly button: Mesh;
    private readonly buttonLight: StandardMaterial;
    private shown = { banner: "", meters: "", line: -1, splash: "" };

    constructor(
        private readonly kit: FloorKit,
        private readonly machine: SlotMachine,
        color: string,
        stops: readonly number[] | null,
    ) {
        const layer = (index: number): number => FRONT - LAYER * index;
        const screen = (name: string, panel: typeof SCREEN, index: number, isClear: boolean): Screen =>
            buildScreen(kit, name, panel, layer(index), isClear, PIXELS_PER_METRE);
        const solid = this.buildBody(color);
        screen("touchScreen", SCREEN, 1, false).paint((ctx, width) => paintTouchScreen(ctx, width / SCREEN.width));
        screen("touchBelly", TOUCH_BELLY, 1, false).paint(paintTouchBelly);
        this.buildConsoleTop();
        this.reels = new TouchReels(kit, machine, stops ?? openingTouchStops(), layer(2));
        this.lines = screen("touchLines", REELS, 4, true);
        this.banner = screen("touchBanner", BANNER, 2, true);
        this.meters = screen("touchMeters", METERS, 2, false);
        this.splash = screen("touchSplash", { ...REELS, height: 0.3 }, 5, true);
        this.coins = new TouchCoins(kit, layer(6));
        const { front } = TOUCH_EDGE;
        const [violet, cyan] = [[0.75, 0.4, 1] as const, [0.3, 0.9, 1] as const];
        this.lamps = new SlotLamps(kit, {
            lamps: TOUCH_LAMPS,
            front: { marquee: front, left: front, right: front, lip: front },
            colors: { marquee: violet, left: violet, right: cyan, lip: cyan },
        });
        this.lines.mesh.setEnabled(false);
        this.splash.mesh.setEnabled(false);
        this.buttonLight = this.buttonMaterial();
        this.button = this.buildButton();
        this.pushButton(0);
        createStationLight(kit, "touchLight").includedOnlyMeshes = [...solid, this.button];
    }

    private buildBody(color: string): Mesh[] {
        const { kit } = this;
        const paint = kit.material("touchBody", { color, glow: 0.7, shine: 0.6 });
        const chrome = kit.polished("touchChrome", { color: "#C9D2E3", glow: 0.35, shine: 0.9 });
        const strip = kit.material("touchStrip", { color: "#0B0918", glow: 0.5, shine: 0.3 });
        const { width, bottom, top, back } = CABINET;
        const rim = { width: width + 0.04, front: FRONT - 0.02, back: back + 0.02 };
        return [
            buildBlock(kit, paint, { width, bottom, top, front: FRONT, back }),
            buildBlock(kit, chrome, { ...rim, bottom: 0, top: bottom }),
            buildBlock(kit, chrome, { ...rim, bottom: top, top: CABINET_HEIGHT }),
            ...[-1, 1].map((side) =>
                buildBlock(kit, strip, {
                    x: side * TOUCH_EDGE.x,
                    width: TOUCH_EDGE.width,
                    bottom: CONSOLE.back,
                    top,
                    front: TOUCH_EDGE.front,
                    back: FRONT + 0.01,
                }),
            ),
            buildConsole(kit, paint),
        ];
    }

    private buildConsoleTop(): void {
        const size = { x: 0, y: 0, width: CONSOLE.width - 0.004, height: CONSOLE_LENGTH - 0.004 };
        const top = buildScreen(this.kit, "touchConsole", size, 0, false, PIXELS_PER_METRE);
        top.paint(paintTouchConsole);
        const { y, z } = onConsole(0, CONSOLE_LENGTH / 2, 0.002);
        top.mesh.position.set(0, toScene(y), toScene(z));
        top.mesh.rotation.x = Math.PI / 2 - Math.atan2(-OUT_OF_CONSOLE.z, OUT_OF_CONSOLE.y);
    }

    private buttonMaterial(): StandardMaterial {
        const [width, height] = [SPIN_BUTTON.width, SPIN_BUTTON.depth].map((metres) =>
            Math.round(metres * BUTTON_PIXELS),
        );
        const texture = this.kit.texture("touchSpin", width, height, (ctx) => paintSpinButton(ctx, width, height));
        return this.kit.material("touchSpin", { texture, glow: 0.8, shine: 0.5 });
    }

    private buildButton(): Mesh {
        const { width, depth, out } = SPIN_BUTTON;
        const edge = new Vector4(0.02, 0.45, 0.05, 0.55);
        const top = new Vector4(0, 0, 1, 1);
        const mesh = MeshBuilder.CreateBox(
            "touchSpin",
            {
                width: toScene(width),
                height: toScene(out),
                depth: toScene(depth),
                faceUV: [edge, edge, edge, edge, top, edge],
                topBaseAt: 1,
                wrap: true,
            },
            this.kit.scene,
        );
        mesh.rotation.x = -Math.atan2(-OUT_OF_CONSOLE.z, OUT_OF_CONSOLE.y);
        return this.kit.place(mesh, this.buttonLight);
    }

    /** @param pressed How far in the button is, from 0 to 1. */
    public pushButton(pressed: number): void {
        const { x, y, z } = spinButtonTop(pressed);
        const half = SPIN_BUTTON.out / 2;
        this.button.position.set(
            toScene(x),
            toScene(y - OUT_OF_CONSOLE.y * half),
            toScene(z - OUT_OF_CONSOLE.z * half),
        );
    }

    /** @param light How bright the button glows, from 0 to 1. */
    public lightButton(light: number): void {
        this.buttonLight.emissiveColor.setAll(0.35 + 0.65 * light);
    }

    /** Shows how many free spins are left and what they won, or the name of the machine. */
    public showBanner(freeSpins: { readonly left: number; readonly won: string } | null): void {
        const key = freeSpins === null ? "name" : `${freeSpins.left} ${freeSpins.won}`;
        if (key !== this.shown.banner) {
            this.shown.banner = key;
            this.banner.paint((ctx, width, height) => paintBanner(ctx, width, height, freeSpins));
        }
    }

    public showMeters(meters: TouchMeters): void {
        const key = JSON.stringify(meters);
        if (key !== this.shown.meters) {
            this.shown.meters = key;
            this.meters.paint((ctx, width, height) => paintMeters(ctx, width, height, meters));
        }
    }

    /** Shows the lines that won, one after another, or nothing for a result of null. */
    public showLines(result: SpinResult | null, seconds: number): void {
        const wins = result?.lineWins ?? [];
        const line = wins.length === 0 ? -1 : wins[Math.floor(seconds / LINE_SECONDS) % wins.length].line;
        if (line === this.shown.line) {
            return;
        }
        this.shown.line = line;
        this.lines.mesh.setEnabled(line >= 0);
        if (line >= 0) {
            this.lines.paint((ctx, width, height) => {
                ctx.clearRect(0, 0, width, height);
                paintTouchLine(ctx, width, height, line, this.machine.lines[line]);
            });
        }
    }

    /** Large words in front of the reels, or nothing. */
    public showSplash(words: { readonly title: string; readonly amount: string } | null): void {
        const key = words === null ? "" : `${words.title}|${words.amount}`;
        if (key === this.shown.splash) {
            return;
        }
        this.shown.splash = key;
        this.splash.mesh.setEnabled(words !== null);
        if (words !== null) {
            this.splash.paint((ctx, width, height) => paintSplash(ctx, width, height, words.title, words.amount));
        }
    }
}
