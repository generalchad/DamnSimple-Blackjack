import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Point } from "../figures/Space";
import { FloorKit, toScene } from "../floor/FloorKit";
import { STILL_FRONT } from "./CabinetArt";
import { CABINET, CONSOLE, FRONT, LEVER, leverTip, LIP_FRONT, onConsole, OUT_OF_CONSOLE } from "./CabinetLayout";

/** A flat four-sided face, from its lower left corner and on against the clock, as somebody in front of it sees it. */
export interface Face {
    readonly corners: readonly [Point, Point, Point, Point];
    readonly normal: Point;
    /** Which part of the texture it shows: from the lower left corner to the upper right one. */
    readonly picture?: readonly [left: number, bottom: number, right: number, top: number];
}

/** Flat faces in one mesh, in metres. */
export function buildFaces(kit: FloorKit, name: string, material: StandardMaterial, faces: readonly Face[]): Mesh {
    const data = new VertexData();
    const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
    for (const { corners, normal, picture = [0, 0, 1, 1] } of faces) {
        const first = positions.length / 3;
        const [left, bottom, right, top] = picture;
        for (const { x, y, z } of corners) {
            positions.push(toScene(x), toScene(y), toScene(z));
            normals.push(normal.x, normal.y, normal.z);
        }
        uvs.push(left, bottom, right, bottom, right, top, left, top);
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    Object.assign(data, { positions, normals, uvs, indices });
    const mesh = kit.place(new Mesh(name, kit.scene), material);
    data.applyToMesh(mesh);
    return mesh;
}

const HALF = CONSOLE.width / 2;
const TOWARD_PLAYER: Point = { x: 0, y: 0, z: -1 };

/** The sloping top of the console, a little above its body. */
export function consoleTop(out: number, picture?: Face["picture"]): Face {
    return {
        corners: [
            onConsole(-HALF, STILL_FRONT.console, out),
            onConsole(HALF, STILL_FRONT.console, out),
            onConsole(HALF, 0, out),
            onConsole(-HALF, 0, out),
        ],
        normal: OUT_OF_CONSOLE,
        ...(picture !== undefined && { picture }),
    };
}

/** The body of the console, under its top. */
export function buildConsole(kit: FloorKit, material: StandardMaterial): Mesh {
    const { back, front, lip, foot } = CONSOLE;
    const at = (x: number, y: number, z: number): Point => ({ x, y, z });
    const side = (x: number): Face => ({
        corners: [at(x, foot, FRONT), at(x, lip, LIP_FRONT), at(x, front, LIP_FRONT), at(x, back, FRONT)],
        normal: { x: Math.sign(x), y: 0, z: 0 },
    });
    return buildFaces(kit, "part", material, [
        consoleTop(0),
        {
            corners: [
                at(-HALF, lip, LIP_FRONT),
                at(HALF, lip, LIP_FRONT),
                at(HALF, front, LIP_FRONT),
                at(-HALF, front, LIP_FRONT),
            ],
            normal: TOWARD_PLAYER,
        },
        {
            corners: [
                at(-HALF, foot, FRONT),
                at(HALF, foot, FRONT),
                at(HALF, lip, LIP_FRONT),
                at(-HALF, lip, LIP_FRONT),
            ],
            normal: { x: 0, y: -0.94, z: -0.34 },
        },
        side(-HALF),
        side(HALF),
    ]);
}

/** The painted front of a machine that nobody sits at: the upright part, the top of the console, and its lip. */
export function buildStillFront(kit: FloorKit, material: StandardMaterial): Mesh {
    const { height, console: consoleLength, lip } = STILL_FRONT;
    const whole = height + consoleLength + lip;
    const [consoleFrom, lipFrom] = [1 - height / whole, lip / whole];
    const { bottom, top } = CABINET;
    const z = FRONT - 0.004;
    const upright = (from: number, to: number, at: number, picture: Face["picture"]): Face => ({
        corners: [
            { x: -HALF, y: from, z: at },
            { x: HALF, y: from, z: at },
            { x: HALF, y: to, z: at },
            { x: -HALF, y: to, z: at },
        ],
        normal: TOWARD_PLAYER,
        ...(picture !== undefined && { picture }),
    });
    return buildFaces(kit, "part", material, [
        upright(bottom, top, z, [0, consoleFrom, 1, 1]),
        consoleTop(0.004, [0, lipFrom, 1, consoleFrom]),
        upright(CONSOLE.lip, CONSOLE.front, LIP_FRONT - 0.004, [0, 0, 1, lipFrom]),
    ]);
}

/** The disc on the side of the cabinet that the handle turns in. */
export function buildHub(kit: FloorKit, material: StandardMaterial): Mesh {
    const { x, y, z } = LEVER.hub;
    const inside = CABINET.width / 2 - 0.01;
    const mesh = MeshBuilder.CreateCylinder(
        "part",
        { diameter: toScene(0.12), height: toScene(x + 0.014 - inside), tessellation: 24 },
        kit.scene,
    );
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(toScene((x + 0.014 + inside) / 2), toScene(y), toScene(z));
    return kit.place(mesh, material);
}

/** The handle standing up, from its hub at the origin: a rod that grows thinner, and the knob on its end. */
export function buildLever(kit: FloorKit, rod: StandardMaterial, knob: StandardMaterial): readonly [Mesh, Mesh] {
    const length = toScene(LEVER.length);
    const bar = MeshBuilder.CreateCylinder(
        "part",
        { diameterBottom: toScene(0.03), diameterTop: toScene(0.018), height: length, tessellation: 14 },
        kit.scene,
    );
    bar.position.y = length / 2;
    const ball = MeshBuilder.CreateSphere("part", { diameter: toScene(2 * LEVER.knob), segments: 10 }, kit.scene);
    ball.position.y = length;
    return [kit.place(bar, rod), kit.place(ball, knob)];
}

/** The handle of a machine that nobody plays at. */
export function buildStillLever(kit: FloorKit, rod: StandardMaterial, knob: StandardMaterial): Mesh[] {
    const { hub } = LEVER;
    const tip = leverTip(0);
    const angle = Math.atan2(hub.z - tip.z, tip.y - hub.y);
    return buildLever(kit, rod, knob).map((mesh) => {
        const up = mesh.position.y;
        mesh.rotation.x = -angle;
        mesh.position.set(toScene(hub.x), toScene(hub.y) + up * Math.cos(angle), toScene(hub.z) - up * Math.sin(angle));
        return mesh;
    });
}
