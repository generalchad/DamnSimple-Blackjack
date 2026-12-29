import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { turnTo } from "./CueBody";

/** What a camera shows. Places are in scene units from whatever it hangs from, and angles in radians. */
export interface CameraSight {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly heading: number;
    /** How far down it looks. */
    readonly pitch: number;
    readonly fieldOfView: number;
}

/** A sight that moves faster than this, in scene units a second, has jumped and not walked. */
const FASTEST_MOVE = 16;
const SMALLEST_JUMP = 0.12;
const MOVE_SECONDS = { least: 0.28, most: 0.9, perUnit: 0.055 };

function difference(a: CameraSight, b: CameraSight): CameraSight {
    return {
        x: a.x - b.x,
        y: a.y - b.y,
        z: a.z - b.z,
        heading: turnTo(b.heading, a.heading),
        pitch: a.pitch - b.pitch,
        fieldOfView: a.fieldOfView - b.fieldOfView,
    };
}

function distanceOf({ x, y, z }: CameraSight): number {
    return Math.hypot(x, y, z);
}

/** From 1 to 0, slow at both ends. */
function easeOut(share: number): number {
    const inside = Math.min(1, Math.max(0, share));
    return 1 - inside * inside * inside * (inside * (6 * inside - 15) + 10);
}

/**
 * Takes a camera from one sight to the next. A sight that moves by itself, because the player walks, is followed at
 * once, and only the jump to another one is smoothed out on top of that.
 */
export class CueCamera {
    private target: CameraSight | null = null;
    private kind = "";
    private jump: { readonly off: CameraSight; readonly lasts: number; seconds: number } | null = null;

    constructor(
        private readonly camera: UniversalCamera,
        private readonly isInstant: () => boolean,
    ) {}

    /** How far the camera still is from where it is going, in scene units. */
    public get distanceLeft(): number {
        return this.jump === null ? 0 : distanceOf(this.jump.off) * easeOut(this.jump.seconds / this.jump.lasts);
    }

    /** @param kind Changes when the player starts to look from somewhere else. */
    public follow(seconds: number, target: CameraSight, kind: string): void {
        const { target: last } = this;
        if (last !== null && !this.isInstant()) {
            const moved = distanceOf(difference(last, target));
            if (kind !== this.kind || moved > SMALLEST_JUMP + FASTEST_MOVE * seconds) {
                const off = this.add(difference(last, target));
                const { least, most, perUnit } = MOVE_SECONDS;
                const turned = (Math.abs(off.heading) + Math.abs(off.pitch)) * 3;
                const lasts = Math.min(most, least + (distanceOf(off) + turned) * perUnit);
                this.jump = { off, lasts, seconds: 0 };
            }
        }
        this.target = target;
        this.kind = kind;
        if (this.jump !== null) {
            this.jump.seconds += seconds;
            if (this.jump.seconds >= this.jump.lasts || this.isInstant()) {
                this.jump = null;
            }
        }
        this.place(target);
    }

    /** What is left of the last jump, with something added to it. */
    private add(more: CameraSight): CameraSight {
        const share = this.jump === null ? 0 : easeOut(this.jump.seconds / this.jump.lasts);
        const off = this.jump?.off ?? more;
        return {
            x: more.x + off.x * share,
            y: more.y + off.y * share,
            z: more.z + off.z * share,
            heading: turnTo(0, more.heading + off.heading * share),
            pitch: more.pitch + off.pitch * share,
            fieldOfView: more.fieldOfView + off.fieldOfView * share,
        };
    }

    private place(target: CameraSight): void {
        const share = this.jump === null ? 0 : easeOut(this.jump.seconds / this.jump.lasts);
        const { off } = this.jump ?? { off: target };
        this.camera.position.set(target.x + off.x * share, target.y + off.y * share, target.z + off.z * share);
        this.camera.rotation.set(target.pitch + off.pitch * share, target.heading + off.heading * share, 0);
        this.camera.fov = target.fieldOfView + off.fieldOfView * share;
    }
}
