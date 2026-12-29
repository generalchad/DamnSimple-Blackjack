import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { DoorwaySide, DOOR_SIGN, signHeights, signOffset } from "../../casino/floor/FloorSurfaces";
import { Theme } from "../../ui/Theme";
import { leafInDoorway } from "./ElevatorRide";
import { FloorKit, toScene } from "./FloorKit";

/** How far a leaf reaches into the wall while it is closed, so that no light shows at its edge. */
const LEAF_IN_WALL = 0.02;

/** The split doors, which slide into the wall. What is inside the wall is not drawn, so it cannot stick out of it. */
export function makeDoors(kit: FloorKit, { doorway, facing }: DoorwaySide) {
    const { centre, width, height } = doorway;
    const half = width / 2;
    const turn = Math.atan2(-facing.x, -facing.z);
    const texture = kit.texture("elevatorInlay", 512, 768, paintDoor);
    const material = kit.material("elevatorBrass", { texture, glow: 0.6, shine: 0.25 });
    const leaves = [-1, 1].map((side) => {
        const leaf = kit.place(
            MeshBuilder.CreatePlane(
                "elevatorDoor",
                {
                    width: toScene(half + LEAF_IN_WALL),
                    height: toScene(height + 0.02),
                    updatable: true,
                },
                kit.scene,
            ),
            material,
        );
        leaf.rotation.y = turn;
        return (open: number) => {
            const { width: shown, middle } = leafInDoorway(open);
            const shift = side * (half + LEAF_IN_WALL) * middle;
            leaf.scaling.x = shown;
            // The picture moves with the edge that the two leaves meet at.
            const [left, right] = side > 0 ? [0, shown] : [1 - shown, 1];
            leaf.updateVerticesData("uv", [left, 0, right, 0, right, 1, left, 1]);
            leaf.position.set(
                toScene(centre.x - facing.z * shift),
                toScene(height / 2),
                toScene(centre.z + facing.x * shift),
            );
            leaf.setEnabled(open < 1);
        };
    });
    return (open: number) => leaves.forEach((move) => move(open * open * (3 - 2 * open)));
}

function paintDoor(ctx: CanvasRenderingContext2D): void {
    const c = Theme.color;
    const metal = ctx.createLinearGradient(0, 0, 512, 0);
    [c.walnutDark, c.carpetGold, c.brass, c.feltPrint, c.brass, c.carpetGold, c.walnutDark].forEach((color, i) =>
        metal.addColorStop(i / 6, color),
    );
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, 512, 768);
    ctx.strokeStyle = c.walnut;
    ctx.lineWidth = 4;
    for (const inset of [16, 26]) ctx.strokeRect(inset, 0, 512 - inset * 2, 768);
    ctx.translate(256, 384);
    ctx.fillStyle = c.markerFace;
    ctx.beginPath();
    ctx.moveTo(0, -288);
    ctx.lineTo(94, 0);
    ctx.lineTo(0, 288);
    ctx.lineTo(-94, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.bulbLit;
    for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(0, i % 2 === 0 ? 90 : 52);
        ctx.lineTo(12, 0);
        ctx.fill();
        ctx.rotate(Math.PI / 4);
    }
}

const DIAL = { width: 1024, height: 270, x: 206, y: 198, numbersAt: 138, needle: 108 };
const PANEL = { width: 0.2, height: 1.02, pixels: 640, bottom: 0.9 };

/** How far the needle turns from upright for a floor, clockwise in radians. Between two floors it is in between. */
function needleAngle(floor: number, count: number): number {
    return -1.28 + (2.56 * floor) / (count - 1);
}

/** A brass fan with the number of the floor lit, and the floor's name. The needle is a part of its own. */
function paintDial(ctx: CanvasRenderingContext2D, floors: readonly string[], lit: number): void {
    const c = Theme.color;
    ctx.clearRect(0, 0, DIAL.width, DIAL.height);
    ctx.save();
    ctx.translate(DIAL.x, DIAL.y);
    ctx.font = `42px ${Theme.displayFontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    floors.forEach((_, floor) => {
        const angle = needleAngle(floor, floors.length);
        const [x, y] = [Math.sin(angle) * DIAL.numbersAt, -Math.cos(angle) * DIAL.numbersAt];
        const isLit = floor === lit;
        ctx.shadowColor = c.accent;
        ctx.shadowBlur = isLit ? 22 : 0;
        ctx.fillStyle = isLit ? c.accent : c.brass;
        ctx.fillText(String(floor + 1), x, y);
    });
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = c.brass;
    ctx.fill();
    ctx.fillStyle = c.accent;
    ctx.font = `86px ${Theme.displayFontFamily}`;
    ctx.fillText(floors[lit], 473, -62, 590);
    ctx.restore();
}

/** How a floor's button looks: nothing to play there, ready to press, or pressed until the car arrives. */
type ButtonLight = "closed" | "ready" | "called";

function paintButtons(ctx: CanvasRenderingContext2D, lights: readonly ButtonLight[], floor: number): void {
    const c = Theme.color;
    const [width, height] = [(PANEL.pixels * PANEL.width) / PANEL.height, PANEL.pixels];
    ctx.shadowBlur = 0;
    ctx.fillStyle = c.brass;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = c.walnut;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = c.page;
    ctx.fillRect(28, 26, width - 56, 78);
    ctx.fillStyle = c.accent;
    ctx.font = `64px ${Theme.displayFontFamily}`;
    ctx.fillText(String(floor + 1), width / 2, 68);
    const gap = (height - 130) / lights.length;
    lights.forEach((light, index) => {
        // The highest floor is at the top, as in any elevator.
        const y = 120 + gap * (lights.length - index - 0.5);
        ctx.beginPath();
        ctx.arc(width / 2, y, 31, 0, Math.PI * 2);
        ctx.shadowColor = c.bulbGlow;
        ctx.shadowBlur = light === "called" ? 34 : 0;
        ctx.fillStyle = light === "called" ? c.bulbLit : light === "ready" ? c.signFace : c.bulbDim;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = light === "called" ? c.signOrange : c.walnut;
        ctx.stroke();
        ctx.fillStyle = light === "closed" ? c.walnut : c.page;
        ctx.font = `38px ${Theme.displayFontFamily}`;
        ctx.fillText(String(index + 1), width / 2, y + 2);
    });
}

/** What shows a rider where the car is and where it goes. */
export interface ElevatorDisplay {
    /** Moves the needle, and lights the number of the nearest floor. */
    showFloor(floor: number): void;
    /** Lights the button of the floor that was asked for, until it is null again. */
    showCall(floor: number | null): void;
}

/** The dial over the doors, whose needle follows the car, and the panel of buttons beside them. */
export function makeDisplay(
    kit: FloorKit,
    { doorway, facing, path }: DoorwaySide,
    floors: readonly { readonly name: string; readonly isOpen: boolean }[],
): ElevatorDisplay {
    const { centre, width } = doorway;
    const names = floors.map(({ name }) => name);
    // A plane's front looks along -Z, so it turns to face the player.
    const turn = Math.atan2(-facing.x, -facing.z);
    /** @param along To the right, as somebody in the car sees it. */
    const put = (mesh: Mesh, along: number, height: number, out: number): void => {
        const right = { x: -facing.z, z: facing.x };
        mesh.position.set(
            toScene(centre.x + right.x * along + facing.x * out),
            toScene(height),
            toScene(centre.z + right.z * along + facing.z * out),
        );
        mesh.rotation.y = turn;
    };
    const plane = (name: string, planeWidth: number, height: number): Mesh =>
        MeshBuilder.CreatePlane(name, { width: toScene(planeWidth), height: toScene(height) }, kit.scene);

    const signOut = signOffset(path) + DOOR_SIGN.depth + 0.01;
    const dial = kit.texture("elevatorDial", DIAL.width, DIAL.height, () => undefined);
    const face = kit.place(
        plane("elevatorDial", DOOR_SIGN.width, DOOR_SIGN.height),
        kit.lightMaterial("elevatorDial", dial),
    );
    const { bottom, top: dialTop } = signHeights(doorway);
    put(face, 0, (bottom + dialTop) / 2, signOut);

    const metresPerPixel = DOOR_SIGN.width / DIAL.width;
    const needle = MeshBuilder.CreateDisc("elevatorNeedle", { radius: 1, tessellation: 3 }, kit.scene);
    // Three points on a circle, made into a thin hand that turns about its foot.
    needle.setVerticesData("position", [
        ...[0, 0, 0],
        ...[-9, 0, 0, 0, DIAL.needle, 0, 9, 0, 0, -9, 0, 0].map((pixels) => toScene(pixels * metresPerPixel)),
    ]);
    kit.place(needle, kit.material("elevatorNeedle", { color: Theme.color.neon, glow: 1 }));
    put(needle, (DIAL.x - DIAL.width / 2) * metresPerPixel, dialTop - DIAL.y * metresPerPixel, signOut + 0.01);

    const pixelsWide = Math.round((PANEL.pixels * PANEL.width) / PANEL.height);
    const buttons = kit.texture("elevatorButtons", pixelsWide, PANEL.pixels, () => undefined);
    const panel = kit.place(
        plane("elevatorButtons", PANEL.width, PANEL.height),
        kit.material("elevatorButtons", { texture: buttons, glow: 0.8, shine: 0.2 }),
    );
    put(panel, width / 2 + 0.24, PANEL.bottom + PANEL.height / 2, signOffset(path) + 0.03);

    let lit = -1;
    let call: number | null = null;
    const paint = (): void => {
        const lights = floors.map(({ isOpen }, floor) => (floor === call ? "called" : isOpen ? "ready" : "closed"));
        paintDial(dial.getContext() as unknown as CanvasRenderingContext2D, names, lit);
        paintButtons(buttons.getContext() as unknown as CanvasRenderingContext2D, lights, lit);
        dial.update();
        buttons.update();
    };
    return {
        showFloor: (floor) => {
            needle.rotation.z = -needleAngle(floor, floors.length);
            if (Math.round(floor) !== lit) {
                lit = Math.round(floor);
                paint();
            }
        },
        showCall: (floor) => {
            if (floor !== call) {
                call = floor;
                paint();
            }
        },
    };
}
