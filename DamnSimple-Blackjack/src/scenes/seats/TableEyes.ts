import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Glance } from "./Glance";
import { betweenSights, Sight } from "./Sight";
import { ViewChoice } from "./ViewChoice";

/** How long the change between the two views takes, in seconds. */
const CHANGE_TIME = 0.7;
/** How quickly the eyes follow when there is more to see, as a share of the difference each second. */
const FOLLOW = 5;
/** The eyes never look farther down than this, or left and right would swap. */
const STRAIGHT_DOWN = Math.PI / 2;

/** Points a camera that hangs from a table's node. */
export function showSight(camera: UniversalCamera, { eye, yaw, pitch, fieldOfView, shift }: Sight): void {
    camera.position.copyFromFloats(eye.x, eye.y, eye.z);
    camera.rotation.copyFromFloats(pitch, yaw, 0);
    camera.fov = fieldOfView;
    camera.unfreezeProjectionMatrix();
    if (shift.right !== 0 || shift.up !== 0) {
        const projection = camera.getProjectionMatrix(true);
        // Perspective division turns this Z coefficient into a constant screen offset.
        projection.setRowFromFloats(2, shift.right, shift.up, projection.m[10], projection.m[11]);
        camera.freezeProjectionMatrix(projection);
    }
}

/** What a player at a table sees: their own view or the one from above, and the way from one to the other. */
export class TableEyes {
    private readonly glance: Glance;
    /** From 0 above the table to 1 in the player's own head. */
    private share: number;
    private own: Sight | null = null;

    constructor(
        private readonly camera: UniversalCamera,
        private readonly choice: ViewChoice,
        private readonly isInstant: () => boolean,
    ) {
        this.share = choice.isAbove ? 0 : 1;
        this.glance = new Glance(camera.getScene(), () => {
            const height = camera.getEngine().getInputElementClientRect()?.height ?? 1;
            return camera.fov / Math.max(1, height);
        });
    }

    public get isAbove(): boolean {
        return this.choice.isAbove;
    }

    /** Whether the camera is so near the player's own head that it must not be drawn. */
    public get isInOwnHead(): boolean {
        return this.share > 0.9;
    }

    /** Stops turning the head with the press that is down now, because the hand does something else with it. */
    public stopLooking(): void {
        this.glance.letGo();
    }

    public change(): void {
        this.choice.change();
    }

    /**
     * @param above The view from above.
     * @param own What the player sees from their seat.
     */
    public step(seconds: number, above: Sight, own: Sight): void {
        const goal = this.isAbove ? 0 : 1;
        const most = this.isInstant() ? 1 : seconds / CHANGE_TIME;
        this.share += Math.min(most, Math.max(-most, goal - this.share));
        const following = this.isInstant() ? 1 : 1 - Math.exp(-FOLLOW * seconds);
        this.own = this.own === null || this.share === 0 ? own : betweenSights(this.own, own, following);
        this.glance.step(seconds);

        const eased = this.share * this.share * (3 - 2 * this.share);
        const sight = betweenSights(above, this.own, eased);
        const { turn, tilt } = this.glance.offset;
        showSight(this.camera, {
            ...sight,
            yaw: sight.yaw + turn * eased,
            pitch: Math.min(STRAIGHT_DOWN, sight.pitch + tilt * eased),
        });
    }

    public dispose(): void {
        this.glance.dispose();
    }
}
