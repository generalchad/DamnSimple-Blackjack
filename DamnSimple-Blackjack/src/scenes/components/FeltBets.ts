import { PointerEventTypes, PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { PressGesture } from "../../ui/PressGesture";
import { Theme } from "../../ui/Theme";
import { ChipMeshes, FELT_CLEARANCE } from "./ChipMeshes";
import { pointOnTable } from "./FeltPointer";
import { FeltZone, layoutSpot, zoneAt, ZoneChips, ZONE_CORNER, zoneOutline } from "./FeltZoneLayout";

const RIGHT_BUTTON = 2;
const NO_CHIPS: ZoneChips = { stake: 0, winnings: 0 };
const MARK_WIDTH = 0.06;

export interface FeltBetsHandlers {
    /** A tap or click on a spot. */
    onAdd(zoneId: string): void;
    /** A long press or right-click on a spot. */
    onRemove(zoneId: string): void;
    /** The mouse or a finger reached another spot. */
    onPoint(zoneId: string): void;
}

interface Spot {
    readonly zone: FeltZone;
    readonly own: TransformNode;
    readonly others: TransformNode;
    readonly mark: Mesh;
    shown: ZoneChips;
}

/** The betting spots of a table: their chips, a mark round the chosen one, and the taps that bet on them. */
export class FeltBets {
    private readonly scene: Scene;
    private readonly chips: ChipMeshes;
    private readonly markMaterial: StandardMaterial;
    private readonly spots: readonly Spot[];
    private readonly pointerObserver: Observer<PointerInfo>;
    private readonly press: PressGesture<string>;
    private pressId: number | null = null;
    private isOpen = false;
    private chosenId: string | null = null;

    /** @param root The node the table hangs from, with its felt at height 0. */
    constructor(
        private readonly root: TransformNode,
        private readonly zones: readonly FeltZone[],
        private readonly handlers: FeltBetsHandlers,
    ) {
        this.scene = root.getScene();
        this.chips = new ChipMeshes(this.scene);
        this.press = new PressGesture<string>(handlers.onAdd, handlers.onRemove);
        this.markMaterial = new StandardMaterial("betSpotMark", this.scene);
        this.markMaterial.emissiveColor = Color3.FromHexString(Theme.color.bulbLit);
        this.markMaterial.disableLighting = true;
        this.spots = zones.map((zone) => {
            const [own, others] = ["betSpot", "othersSpot"].map((name) => {
                const chips = new TransformNode(`${name}_${zone.id}`, this.scene);
                chips.parent = root;
                chips.position.set(zone.x, FELT_CLEARANCE, zone.z);
                return chips;
            });
            return { zone, own, others, mark: this.createMark(zone), shown: NO_CHIPS };
        });
        // The scene passes on only what the panels over it let through.
        this.pointerObserver = this.scene.onPointerObservable.add(
            ({ type, event }) => this.onPointer(type, event as PointerEvent),
            PointerEventTypes.POINTERDOWN | PointerEventTypes.POINTERMOVE,
        );
        // On the window, because a press can slide over a panel and end there.
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onUp);
        window.addEventListener("pointercancel", this.onCancel);
    }

    private createMark(zone: FeltZone): Mesh {
        const path = (inset: number): Vector3[] =>
            zoneOutline(zone, inset, ZONE_CORNER).map(({ x, z }) => new Vector3(x, 0, z));
        const mark = MeshBuilder.CreateRibbon(
            `betSpotMark_${zone.id}`,
            { pathArray: [path(-MARK_WIDTH), path(0)], closePath: true, sideOrientation: Mesh.DOUBLESIDE },
            this.scene,
        );
        mark.parent = this.root;
        mark.position.set(zone.x, FELT_CLEARANCE, zone.z);
        mark.material = this.markMaterial;
        mark.isPickable = false;
        mark.setEnabled(false);
        return mark;
    }

    /** Takes bets, or stops taking them. The chips stay where they are. */
    public setOpen(isOpen: boolean): void {
        this.isOpen = isOpen;
        this.release();
        this.showMark();
    }

    /** Marks the spot that the keyboard bets on. */
    public choose(zoneId: string): void {
        this.chosenId = zoneId;
        this.showMark();
    }

    private showMark(): void {
        for (const { zone, mark } of this.spots) {
            mark.setEnabled(this.isOpen && zone.id === this.chosenId);
        }
    }

    /** Puts chips on the spots. A spot that is missing holds none. */
    public show(bets: Readonly<Record<string, ZoneChips>>): void {
        for (const spot of this.spots) {
            const next = bets[spot.zone.id] ?? NO_CHIPS;
            if (areSameChips(next, spot.shown)) {
                continue;
            }
            spot.shown = next;
            const layout = layoutSpot(spot.zone, next);
            for (const whose of ["own", "others"] as const) {
                const { chips, scale, x } = layout[whose];
                this.chips.place(chips, spot[whose]);
                spot[whose].scaling.setAll(scale);
                spot[whose].position.x = spot.zone.x + x;
            }
        }
    }

    private onPointer(type: number, event: PointerEvent): void {
        const { button, pointerId, pointerType, clientX, clientY } = event;
        // A finger that moves is not pointing at anything new.
        const isPress = type === PointerEventTypes.POINTERDOWN;
        if (!this.isOpen || (!isPress && pointerType !== "mouse")) {
            return;
        }
        const spot = pointOnTable(this.root, event);
        const zone = spot && zoneAt(this.zones, spot.x, spot.z);
        if (zone === null) {
            return;
        }
        if (zone.id !== this.chosenId) {
            this.handlers.onPoint(zone.id);
        }
        if (!isPress) {
            return;
        }
        if (button === RIGHT_BUTTON) {
            this.handlers.onRemove(zone.id);
        } else if (button === 0 && this.pressId === null) {
            this.pressId = pointerId;
            this.press.down(zone.id, clientX, clientY);
        }
    }

    private readonly onMove = ({ pointerId, clientX, clientY }: PointerEvent): void => {
        if (pointerId === this.pressId) {
            this.press.move(clientX, clientY);
        }
    };

    private readonly onUp = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.pressId) {
            this.press.up();
            this.pressId = null;
        }
    };

    private readonly onCancel = ({ pointerId }: PointerEvent): void => {
        if (pointerId === this.pressId) {
            this.release();
        }
    };

    private release(): void {
        this.press.cancel();
        this.pressId = null;
    }

    public dispose(): void {
        this.release();
        this.scene.onPointerObservable.remove(this.pointerObserver);
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onUp);
        window.removeEventListener("pointercancel", this.onCancel);
        for (const { own, others, mark } of this.spots) {
            own.dispose();
            others.dispose();
            mark.dispose();
        }
        this.markMaterial.dispose();
        this.chips.dispose();
    }
}

function areSameChips(a: ZoneChips, b: ZoneChips): boolean {
    return (
        a.stake === b.stake &&
        a.winnings === b.winnings &&
        (a.backing ?? 0) === (b.backing ?? 0) &&
        (a.others ?? 0) === (b.others ?? 0)
    );
}
