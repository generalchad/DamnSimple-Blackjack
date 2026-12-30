import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { BUTTON_OUT, buttonHeights, CAR_PANEL, CarCorner, carCorners, PANEL_OUT } from "../../casino/floor/CarPanel";
import type { DoorwaySide } from "../../casino/floor/FloorSurfaces";
import { Theme } from "../../ui/Theme";
import { BUTTON_TRAVEL } from "./ButtonPress";
import { FloorKit, toScene } from "./FloorKit";

/** How a floor's button looks: nothing to play there, ready to press, or pressed until the car arrives. */
type ButtonLight = "closed" | "ready" | "called";
type Context = CanvasRenderingContext2D;

const PIXELS_PER_METRE = 1050;
const FACE = {
    width: Math.round(CAR_PANEL.width * PIXELS_PER_METRE),
    height: Math.round((CAR_PANEL.top - CAR_PANEL.bottom) * PIXELS_PER_METRE),
};
/** The tops of the buttons are painted in a column beside the panel. */
const CAP = 128;
const PICTURE = { width: FACE.width + CAP, height: FACE.height };
const SIDES = 24;
/** The top of a button is a little rounder than its rim. */
const CAP_RADIUS = CAR_PANEL.buttonRadius;
const RIM = CAP_RADIUS + 0.004;

/** The panel in the right corner of the car, with a button and a name for every floor. All of it is one mesh. */
export class CarButtons {
    private readonly corner: CarCorner;
    private readonly mesh: Mesh;
    private readonly texture: DynamicTexture;
    private readonly rows: readonly number[];
    /** Where each button's points begin in the mesh, with how far in it is. */
    private readonly buttons: { readonly first: number; readonly count: number; depth: number }[] = [];
    private readonly positions: number[] = [];
    private called: number | null = null;
    private here = 0;

    constructor(
        kit: FloorKit,
        door: DoorwaySide,
        private readonly floors: readonly { readonly name: string; readonly isOpen: boolean }[],
    ) {
        this.corner = carCorners(door)[1];
        this.rows = buttonHeights(floors.length);
        this.texture = kit.texture("carButtons", PICTURE.width, PICTURE.height, () => undefined);
        this.mesh = kit.place(
            new Mesh("carButtons", kit.scene),
            kit.material("carButtons", { texture: this.texture, glow: 0.72, shine: 0.3 }),
        );
        this.build();
        this.paint();
    }

    /** Lights the button of the floor that the car goes to. */
    public light(floor: number | null): void {
        if (floor !== this.called) {
            this.called = floor;
            this.paint();
        }
    }

    public showFloor(floor: number): void {
        if (floor !== this.here) {
            this.here = floor;
            this.paint();
        }
    }

    /** @param depth How far in, from 0 to 1. */
    public push(floor: number, depth: number): void {
        const button = this.buttons[floor];
        const { facing } = this.corner;
        const move = toScene((button.depth - depth) * BUTTON_TRAVEL);
        if (move === 0) {
            return;
        }
        for (let vertex = button.first; vertex < button.first + button.count; vertex++) {
            this.positions[vertex * 3] += facing.x * move;
            this.positions[vertex * 3 + 2] += facing.z * move;
        }
        button.depth = depth;
        this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
    }

    private build(): void {
        const { centre, facing, right } = this.corner;
        const { positions } = this;
        const normals: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];
        const vertex = (aside: number, height: number, out: number, tilt: readonly number[], u: number, v: number) => {
            positions.push(
                toScene(centre.x + right.x * aside + facing.x * out),
                toScene(height),
                toScene(centre.z + right.z * aside + facing.z * out),
            );
            const [toRight, up, forward] = tilt;
            normals.push(right.x * toRight + facing.x * forward, up, right.z * toRight + facing.z * forward);
            uvs.push(u / PICTURE.width, 1 - v / PICTURE.height);
            return positions.length / 3 - 1;
        };
        const { width, bottom, top } = CAR_PANEL;
        const [left, , ,] = [
            vertex(-width / 2, bottom, PANEL_OUT, [0, 0, 1], 0, FACE.height),
            vertex(width / 2, bottom, PANEL_OUT, [0, 0, 1], FACE.width, FACE.height),
            vertex(width / 2, top, PANEL_OUT, [0, 0, 1], FACE.width, 0),
            vertex(-width / 2, top, PANEL_OUT, [0, 0, 1], 0, 0),
        ];
        indices.push(left, left + 1, left + 2, left, left + 2, left + 3);

        this.rows.forEach((row, floor) => {
            const first = positions.length / 3;
            const picture = { u: FACE.width + CAP / 2, v: (floor + 0.5) * CAP };
            const middle = vertex(
                CAR_PANEL.buttons,
                row,
                PANEL_OUT + BUTTON_OUT + 0.003,
                [0, 0, 1],
                picture.u,
                picture.v,
            );
            for (let side = 0; side <= SIDES; side++) {
                const angle = (side / SIDES) * Math.PI * 2;
                const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
                const ring = (radius: number, out: number, tilt: number, share: number): number =>
                    vertex(
                        CAR_PANEL.buttons + cos * radius,
                        row + sin * radius,
                        PANEL_OUT + out,
                        [cos * tilt, sin * tilt, Math.sqrt(1 - tilt * tilt)],
                        picture.u + cos * share * (CAP / 2 - 2),
                        picture.v - sin * share * (CAP / 2 - 2),
                    );
                const at = ring(CAP_RADIUS, BUTTON_OUT, 0.35, 0.86);
                ring(RIM, BUTTON_OUT - 0.004, 0.8, 0.95);
                ring(RIM, 0, 0.98, 1);
                if (side > 0) {
                    indices.push(middle, at - 3, at);
                    for (const step of [0, 1]) {
                        indices.push(
                            at - 3 + step,
                            at - 2 + step,
                            at + 1 + step,
                            at - 3 + step,
                            at + 1 + step,
                            at + step,
                        );
                    }
                }
            }
            this.buttons.push({ first, count: positions.length / 3 - first, depth: 0 });
        });
        const data = new VertexData();
        Object.assign(data, { positions, normals, uvs, indices });
        data.applyToMesh(this.mesh, true);
    }

    private paint(): void {
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        const ctx = this.texture.getContext() as unknown as Context;
        const lights = this.floors.map(({ isOpen }, floor): ButtonLight =>
            floor === this.called ? "called" : isOpen ? "ready" : "closed",
        );
        ctx.shadowBlur = 0;
        this.paintFace(ctx, lights);
        lights.forEach((light, floor) => paintCap(ctx, light, floor));
        this.texture.update();
    }

    private paintFace(ctx: Context, lights: readonly ButtonLight[]): void {
        const c = Theme.color;
        const { width, height } = FACE;
        const plate = ctx.createLinearGradient(0, 0, width, height);
        plate.addColorStop(0, "#3A2A16");
        plate.addColorStop(0.5, "#241808");
        plate.addColorStop(1, "#33240F");
        ctx.fillStyle = plate;
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = c.brass;
        ctx.lineWidth = 7;
        ctx.strokeRect(8, 8, width - 16, height - 16);
        ctx.lineWidth = 2;
        ctx.strokeRect(20, 20, width - 40, height - 40);
        ctx.textBaseline = "middle";

        // The number of the floor that the car is at, behind glass.
        ctx.fillStyle = "#0A0705";
        ctx.fillRect(width / 2 - 78, 46, 156, 118);
        ctx.strokeRect(width / 2 - 78, 46, 156, 118);
        ctx.textAlign = "center";
        ctx.fillStyle = c.accent;
        ctx.shadowColor = c.accent;
        ctx.shadowBlur = 18;
        ctx.font = `96px ${Theme.displayFontFamily}`;
        ctx.fillText(String(this.here + 1), width / 2, 110);
        ctx.shadowBlur = 0;

        ctx.textAlign = "left";
        const x = (CAR_PANEL.width / 2 + CAR_PANEL.buttons) * PIXELS_PER_METRE;
        const radius = RIM * PIXELS_PER_METRE;
        const wordsAt = x + radius + 22;
        this.floors.forEach(({ name }, floor) => {
            const y = (CAR_PANEL.top - this.rows[floor]) * PIXELS_PER_METRE;
            const light = lights[floor];
            ctx.beginPath();
            ctx.arc(x, y, radius + 7, 0, Math.PI * 2);
            ctx.shadowColor = c.bulbGlow;
            ctx.shadowBlur = light === "called" ? 46 : 0;
            ctx.fillStyle = light === "called" ? c.bulbLit : c.brass;
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = light === "closed" ? "#8F7A55" : light === "called" ? c.bulbLit : c.feltPrint;
            const room = width - wordsAt - 34;
            ctx.font = `40px ${Theme.displayFontFamily}`;
            const lines = inLines(ctx, name, room);
            const size = lines.length > 1 ? 32 : 40;
            ctx.font = `${size}px ${Theme.displayFontFamily}`;
            lines.forEach((line, index) =>
                ctx.fillText(line, wordsAt, y + 2 + (index - (lines.length - 1) / 2) * size * 1.02, room),
            );
        });
    }
}

/** Breaks a name in two where that makes it fit better. */
function inLines(ctx: Context, name: string, room: number): string[] {
    const words = name.split(" ");
    if (words.length < 2 || ctx.measureText(name).width <= room) {
        return [name];
    }
    const splits = words
        .slice(1)
        .map((_, index) => [words.slice(0, index + 1).join(" "), words.slice(index + 1).join(" ")]);
    const longest = (lines: readonly string[]): number => Math.max(...lines.map((line) => ctx.measureText(line).width));
    const [first, ...others] = splits;
    return others.reduce((best, split) => (longest(split) < longest(best) ? split : best), first);
}

/** The top of a button: glass with the number in it, and a brass rim. */
function paintCap(ctx: Context, light: ButtonLight, floor: number): void {
    const c = Theme.color;
    const [left, top, half] = [FACE.width, floor * CAP, CAP / 2];
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, CAP, CAP);
    ctx.clip();
    ctx.translate(left + half, top + half);
    ctx.fillStyle = c.brass;
    ctx.fillRect(-half, -half, CAP, CAP);
    const glass = ctx.createRadialGradient(-10, -14, 4, 0, 0, half * 0.86);
    const [bright, dim] = {
        called: ["#FFF6D8", c.bulbLit],
        ready: ["#FFF8E6", "#D9C79C"],
        closed: ["#8A7B60", "#5B4F3B"],
    }[light];
    glass.addColorStop(0, bright);
    glass.addColorStop(1, dim);
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.8, 0, Math.PI * 2);
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.fillStyle = light === "closed" ? "#2E2618" : "#1D1408";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `62px ${Theme.displayFontFamily}`;
    ctx.fillText(String(floor + 1), 0, 4);
    ctx.restore();
}
