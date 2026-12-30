import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { DoorwaySide, DOOR_SIGN, signHeights, signOffset } from "../../casino/floor/FloorSurfaces";
import { Theme } from "../../ui/Theme";
import { CarButtons } from "./CarButtons";
import { leafInDoorway } from "./ElevatorRide";
import { FloorKit, toScene } from "./FloorKit";

/** How far a leaf reaches into the wall while it is closed, so that no light shows at its edge. */
const LEAF_IN_WALL = 0.02;

/** The split doors, which slide into the wall. What is inside the wall is not drawn, so it cannot stick out of it. */
export function makeDoors(kit: FloorKit, { doorway, facing }: DoorwaySide) {
    const { centre, width, height } = doorway;
    const reach = width / 2 + LEAF_IN_WALL;
    const texture = kit.texture("elevatorInlay", 512, 768, paintDoor);
    // Both leaves are one mesh, which draws in one go.
    const doors = kit.place(
        new Mesh("elevatorDoors", kit.scene),
        kit.polished("elevatorBrass", { texture, glow: 0.45, shine: 0.25 }),
    );
    const show = (open: number, isFirst = false): void => {
        const positions: number[] = [];
        const uvs: number[] = [];
        for (const side of [-1, 1]) {
            const { width: shown, edge } = leafInDoorway(open);
            // From the left to the right of somebody in the car. The picture moves with the edge that the leaves meet at.
            const ends = [
                { along: side * edge, picture: side > 0 ? 0 : 1 },
                { along: side, picture: side > 0 ? shown : 1 - shown },
            ].sort((one, other) => one.along - other.along);
            for (const { along, picture } of ends) {
                for (const top of [0, 1]) {
                    positions.push(
                        toScene(centre.x - facing.z * along * reach),
                        toScene(top * (height + 0.02) - 0.01),
                        toScene(centre.z + facing.x * along * reach),
                    );
                    uvs.push(picture, top);
                }
            }
        }
        if (isFirst) {
            const data = new VertexData();
            data.positions = positions;
            data.uvs = uvs;
            data.normals = Array.from({ length: 8 }, () => [facing.x, 0, facing.z]).flat();
            data.indices = [0, 4].flatMap((first) => [0, 2, 3, 0, 3, 1].map((corner) => first + corner));
            data.applyToMesh(doors, true);
        } else {
            doors.updateVerticesData(VertexBuffer.PositionKind, positions);
            doors.updateVerticesData(VertexBuffer.UVKind, uvs);
        }
        doors.setEnabled(open < 1);
    };
    show(0, true);
    return (open: number) => show(open * open * (3 - 2 * open));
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

/** What shows a rider where the car is and where it goes. */
export interface ElevatorDisplay {
    /** Moves the needle, and lights the number of the nearest floor. */
    showFloor(floor: number): void;
    /** Lights the button of the floor that was asked for, until it is null again. */
    showCall(floor: number | null): void;
    /** Holds a floor's button this far in, from 0 to 1. */
    pushButton(floor: number, depth: number): void;
}

/** The dial over the doors, whose needle follows the car, and the buttons beside them. */
export function makeDisplay(
    kit: FloorKit,
    side: DoorwaySide,
    floors: readonly { readonly name: string; readonly isOpen: boolean }[],
): ElevatorDisplay {
    const { doorway, facing, path } = side;
    const { centre } = doorway;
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

    const buttons = new CarButtons(kit, side, floors);
    let lit = -1;
    const paint = (): void => {
        paintDial(dial.getContext() as unknown as CanvasRenderingContext2D, names, lit);
        dial.update();
        buttons.showFloor(lit);
    };
    return {
        showFloor: (floor) => {
            needle.rotation.z = -needleAngle(floor, floors.length);
            if (Math.round(floor) !== lit) {
                lit = Math.round(floor);
                paint();
            }
        },
        showCall: (floor) => buttons.light(floor),
        pushButton: (floor, depth) => buttons.push(floor, depth),
    };
}
