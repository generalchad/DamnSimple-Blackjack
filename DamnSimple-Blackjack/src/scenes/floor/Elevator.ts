import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { DoorwaySide, DOOR_HEIGHT } from "../../casino/floor/FloorSurfaces";
import { Theme } from "../../ui/Theme";
import { FloorKit, toScene } from "./FloorKit";

export interface Dial {
    readonly current: number;
    readonly count: number;
    readonly name: string;
}

/** The split doors slide into the wall, clear of the posts even on a curved landing. */
export function makeDoors(kit: FloorKit, { doorway, facing }: DoorwaySide) {
    const { centre, width } = doorway;
    const half = width / 2;
    const turn = Math.atan2(-facing.x, -facing.z);
    const texture = kit.texture("elevatorInlay", 512, 768, paintDoor);
    const material = kit.material("elevatorBrass", { texture, glow: 0.6, shine: 0.25 });
    const leaves = [-1, 1].map((side) => {
        const leaf = kit.place(
            MeshBuilder.CreatePlane(
                "elevatorDoor",
                {
                    width: toScene(half + 0.02),
                    height: toScene(DOOR_HEIGHT + 0.02),
                },
                kit.scene,
            ),
            material,
        );
        leaf.rotation.y = turn;
        return (open: number) => {
            const shift = side * half * (0.5 + open);
            leaf.position.set(
                toScene(centre.x - facing.z * shift),
                toScene(DOOR_HEIGHT / 2),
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

/** A brass fan with a needle and a lit number, in the sign above the doors. */
export function paintDial(ctx: CanvasRenderingContext2D, { current, count, name }: Dial): void {
    const c = Theme.color;
    ctx.translate(206, 198);
    ctx.font = `42px ${Theme.displayFontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const angle = (i: number) => -1.28 + (2.56 * i) / (count - 1);
    for (let i = 0; i < count; i++) {
        ctx.fillStyle = i === current ? c.accent : c.text;
        ctx.fillText(String(i + 1), Math.sin(angle(i)) * 138, -Math.cos(angle(i)) * 138);
    }
    ctx.save();
    ctx.rotate(angle(current));
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(0, -110);
    ctx.lineTo(12, 0);
    ctx.fillStyle = c.neon;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = c.brass;
    ctx.fill();
    ctx.fillStyle = c.accent;
    ctx.font = `86px ${Theme.displayFontFamily}`;
    ctx.fillText(name, 473, -62, 590);
}
