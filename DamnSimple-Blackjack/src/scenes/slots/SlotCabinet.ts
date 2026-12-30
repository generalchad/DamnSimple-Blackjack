import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { CABINET_HEIGHT } from "../../casino/floor/FloorSurfaces";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { MechanicalSlot } from "../../games/slots/rules/SlotMachines";
import type { SpinResult } from "../../games/slots/rules/SlotSpin";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "../floor/FloorKit";
import type { Point } from "../figures/Space";
import { createStationLight } from "../floor/StationLight";
import {
    openingStops,
    PAINT_SIDES,
    paintBelly,
    paintButton,
    paintConsole,
    paintLip,
    paintMarquee,
    paintMessage,
    paintMeter,
    paintPayGlass,
    paintReelShade,
    paintWins,
} from "./CabinetArt";
import {
    BELLY,
    BET_METER,
    buttonTop,
    CABINET,
    CONSOLE,
    CONSOLE_LENGTH,
    DRUM_RADIUS,
    FRONT,
    FrontPanel,
    LEVER,
    leverAngle,
    LIP,
    LIP_FRONT,
    MARQUEE,
    MESSAGE_STRIP,
    onConsole,
    OUT_OF_CONSOLE,
    PAY_GLASS,
    PUSH_BUTTON,
    REEL_WINDOW,
    reelOffset,
    SIDE_PANELS,
} from "./CabinetLayout";
import { buildConsole, buildHub, buildLever } from "./CabinetShell";
import { SlotLamps } from "./SlotLamps";
import { SlotReels } from "./SlotReels";

const PIXELS_PER_METRE = 1500;
/** Pictures stand this far off the front, so that they do not flicker against it. */
const PROUD = 0.002;
/** The front of the drum, behind the glass. */
const REEL_FACE = FRONT + 0.03;
const WALL = (CABINET.width - REEL_WINDOW.width) / 2;
const TRIM = 0.014;
/** How far above and below the window the drum still needs room, behind a front plate this thick. */
const DRUM_ROOM = 0.13;
const PLATE = 0.02;
const BUTTON_PIXELS = 160;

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
    public readonly lamps: SlotLamps;
    private readonly wins: Screen;
    private readonly message: Screen;
    private readonly meter: Screen;
    private readonly lever: TransformNode;
    private readonly buttons: readonly Mesh[];

    constructor(
        private readonly kit: FloorKit,
        private readonly machine: MechanicalSlot,
        stops: readonly number[] | null,
    ) {
        this.reels = new SlotReels(kit, machine, stops ?? openingStops(machine), REEL_FACE + DRUM_RADIUS);
        const brass = kit.polished("slotBrass", { color: Theme.color.brass, glow: 0.35, shine: 0.9 });
        const solid = this.buildBody(brass);
        this.buildFrame();
        const glass = FRONT + 0.006;
        this.screen("slotShade", REEL_WINDOW, glass, true).paint(paintReelShade);
        this.wins = this.screen("slotWins", REEL_WINDOW, glass - 0.001, true);
        this.message = this.screen("slotMessage", MESSAGE_STRIP, FRONT - PROUD, false);
        this.meter = this.screen("slotMeter", BET_METER, FRONT - PROUD, false);
        this.lamps = new SlotLamps(kit);
        this.lever = kit.hang(new TransformNode("slotLever", kit.scene));
        const { hub } = LEVER;
        this.lever.position.set(toScene(hub.x), toScene(hub.y), toScene(hub.z));
        const lever = buildLever(kit, brass, kit.material("slotKnob", { color: this.color, glow: 0.45, shine: 1 }));
        lever.forEach((mesh) => (mesh.parent = this.lever));
        this.setLever(0);
        this.buttons = this.buildButtons();
        this.showWins(null);
        createStationLight(kit, "slotLight").includedOnlyMeshes = [
            ...solid,
            ...lever,
            ...this.buttons,
            ...this.reels.meshes,
        ];
    }

    private get color(): string {
        const { model } = STATION_KINDS[this.machine.id];
        return model.type === "slot-machine" ? model.color : Theme.color.signRed;
    }

    /** The push buttons, in one picture beside each other. */
    private buildButtons(): Mesh[] {
        const { kit } = this;
        const { count, radius, out } = PUSH_BUTTON;
        const tops = kit.texture("slotButtons", BUTTON_PIXELS * count, BUTTON_PIXELS, (ctx) => {
            for (let button = 0; button < count; button++) {
                ctx.save();
                ctx.translate((button + 0.5) * BUTTON_PIXELS, BUTTON_PIXELS / 2);
                ctx.beginPath();
                ctx.rect(-BUTTON_PIXELS / 2, -BUTTON_PIXELS / 2, BUTTON_PIXELS, BUTTON_PIXELS);
                ctx.clip();
                paintButton(ctx, button, BUTTON_PIXELS);
                ctx.restore();
            }
        });
        const material = kit.material("slotButtons", { texture: tops, glow: 0.75, shine: 0.4 });
        return Array.from({ length: count }, (_, button) => {
            const [left, right] = [button / count, (button + 1) / count];
            const edge = new Vector4(left + 0.002, 0.45, left + 0.012, 0.55);
            const mesh = MeshBuilder.CreateCylinder(
                "slotButton",
                {
                    diameter: toScene(2 * radius),
                    height: toScene(out),
                    tessellation: 28,
                    faceUV: [edge, edge, new Vector4(left, 0, right, 1)],
                },
                kit.scene,
            );
            // The slope of the console falls toward the player.
            mesh.rotation.x = -Math.atan2(-OUT_OF_CONSOLE.z, OUT_OF_CONSOLE.y);
            return kit.place(mesh, material);
        });
    }

    /** @param depth How far in the button is, from 0 to 1. */
    public pushButton(button: number, depth: number): void {
        const { x, y, z } = buttonTop(button, depth);
        const half = PUSH_BUTTON.out / 2;
        this.buttons[button].position.set(
            toScene(x),
            toScene(y - OUT_OF_CONSOLE.y * half),
            toScene(z - OUT_OF_CONSOLE.z * half),
        );
    }

    /** @param way How far down the handle is, from 0 to 1. */
    public setLever(way: number): void {
        this.lever.rotation.x = -leverAngle(way);
    }

    private buildBody(brass: StandardMaterial): Mesh[] {
        const paint = this.kit.material("slotBody", {
            color: this.color,
            // As bright as the fronts of the machines beside it, which glow so that they can be read.
            glow: 0.8,
            shine: 0.3,
        });
        const rimmed = this.kit.material("slotTrim", { color: Theme.color.brass, glow: 0.7, shine: 0.8 });
        const dark = this.kit.material("slotInside", { color: Theme.color.page, glow: 0.5 });
        const { width, bottom, top } = CABINET;
        const { back } = CABINET;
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
            buildConsole(this.kit, paint),
            buildHub(this.kit, brass),
            // Bright edges up the front corners, and along the console.
            ...[-1, 1].map((side) =>
                this.bar(
                    brass,
                    { x: (side * width) / 2, y: CONSOLE.back, z: FRONT },
                    { x: (side * width) / 2, y: top, z: FRONT },
                ),
            ),
            this.bar(brass, onConsole(-width / 2, CONSOLE_LENGTH), onConsole(width / 2, CONSOLE_LENGTH)),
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
        picture("slotPayGlass", PAY_GLASS, paintPayGlass);
        SIDE_PANELS.forEach((panel, side) => picture(`slotSide${side}`, panel, PAINT_SIDES[side]));
        picture("slotBelly", BELLY, paintBelly);
        this.screen("slotLip", LIP, LIP_FRONT - PROUD, false).paint((ctx, width, height) =>
            paintLip(ctx, width, height, machine),
        );
        const top = { x: 0, y: 0, width: CONSOLE.width - 0.004, height: CONSOLE_LENGTH - 0.004 };
        const console = this.screen("slotConsole", top, 0, false);
        console.paint((ctx, width, height) => paintConsole(ctx, width, height, machine));
        const middle = onConsole(0, CONSOLE_LENGTH / 2, PROUD);
        console.mesh.position.set(0, toScene(middle.y), toScene(middle.z));
        console.mesh.rotation.x = Math.PI / 2 - Math.atan2(-OUT_OF_CONSOLE.z, OUT_OF_CONSOLE.y);
    }

    /** A round bar between two points, in metres. */
    private bar(material: StandardMaterial, from: Point, to: Point): Mesh {
        const [start, end] = [from, to].map(({ x, y, z }) => new Vector3(toScene(x), toScene(y), toScene(z)));
        const mesh = MeshBuilder.CreateTube(
            "slotBar",
            { path: [start, end], radius: toScene(0.009), tessellation: 12, cap: Mesh.CAP_ALL },
            this.kit.scene,
        );
        return this.kit.place(mesh, material);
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

    /** Shows the bet on the counter. */
    public showBet(amount: string): void {
        this.meter.paint((ctx, width, height) => paintMeter(ctx, width, height, amount));
    }

    public showMessage(text: string, isWin: boolean): void {
        this.message.paint((ctx, width, height) => paintMessage(ctx, width, height, text, isWin));
    }
}
