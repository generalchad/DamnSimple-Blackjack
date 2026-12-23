import { clamp, distanceBetween, FloorPoint, headingVector } from "../floor/FloorGeometry";
import { FloorLayout } from "../floor/FloorLayout";
import { canStandAt, clampToFloor } from "../floor/FloorMovement";
import { FloorWalker, MAX_PITCH, WalkInput } from "../floor/FloorWalker";

/** Walking bumps into things as a player does. Flying goes anywhere. */
export type EyeMode = "walk" | "fly";

export interface EyeInput extends WalkInput {
    /** From -1 to 1. Only for flying. */
    readonly rise: number;
}

export interface EyeView {
    readonly position: FloorPoint;
    readonly height: number;
    readonly heading: number;
    /** How far down they look, in radians. */
    readonly pitch: number;
}

/** Metres each second, and radians each second. */
const FLY_SPEED = 8;
const FLY_TURN_SPEED = 1.9;
/** How low and how high the eyes can fly, in metres. */
const LOWEST = 0.3;
const HIGHEST = 40;
/** The eyes fly at least this high to look at something, above the walls round it, and look down on it steeply. */
const LOOK_HEIGHT = 7;
const LOOK_PITCH = 1.05;
/** How far down the eyes look at a table from in front of it. */
const TABLE_PITCH = 0.35;

/** What the person at the editor sees the casino through. */
export class EditorEyes {
    private walker: FloorWalker;
    private flight: EyeView;
    private currentMode: EyeMode = "walk";

    constructor(
        private layout: FloorLayout,
        private readonly walkingHeight: number,
    ) {
        this.walker = new FloorWalker(layout);
        this.flight = this.view;
    }

    public get mode(): EyeMode {
        return this.currentMode;
    }

    public get view(): EyeView {
        if (this.currentMode === "fly") {
            return this.flight;
        }
        const { position, heading, pitch } = this.walker;
        return { position, height: this.walkingHeight, heading, pitch };
    }

    /** Changes to another casino without moving, unless there is no longer space to stand there. */
    public enter(layout: FloorLayout): void {
        const { view } = this;
        this.layout = layout;
        this.walker = new FloorWalker(layout);
        if (this.currentMode === "walk") {
            this.standAt(view);
        }
    }

    /** Carries on from the same place in another way. */
    public setMode(mode: EyeMode): void {
        const { view } = this;
        if (mode === this.currentMode) {
            return;
        }
        this.currentMode = mode;
        if (mode === "fly") {
            this.flight = view;
        } else {
            this.standAt(view);
        }
    }

    public look(turn: number, tilt: number): void {
        if (this.currentMode === "walk") {
            this.walker.look(turn, tilt);
            return;
        }
        const { heading, pitch } = this.flight;
        this.flight = {
            ...this.flight,
            heading: heading + turn,
            pitch: clamp(pitch + tilt, -MAX_PITCH, Math.PI / 2 - 0.05),
        };
    }

    public step(seconds: number, input: EyeInput): void {
        if (this.currentMode === "walk") {
            this.walker.step(seconds, input);
            return;
        }
        const { forward, sideways, turn, rise } = input;
        this.look(turn * FLY_TURN_SPEED * seconds, 0);
        const { position, height, heading, pitch } = this.flight;
        const ahead = headingVector(heading);
        const reach = FLY_SPEED * seconds;
        const level = forward * Math.cos(pitch);
        this.flight = {
            ...this.flight,
            position: {
                x: position.x + (ahead.x * level + ahead.z * sideways) * reach,
                z: position.z + (ahead.z * level - ahead.x * sideways) * reach,
            },
            height: clamp(height + (rise - forward * Math.sin(pitch)) * reach, LOWEST, HIGHEST),
        };
    }

    /** Goes to a place at once, looking the same way. */
    public goTo(position: FloorPoint): void {
        if (this.currentMode === "fly") {
            this.flight = { ...this.flight, position };
        } else {
            this.standAt({ ...this.view, position });
        }
    }

    /**
     * Goes to where something can be seen well, and turns to it.
     * @param size How long it is, in metres.
     * @param standing Where to look at it from on foot. Without that, the eyes go as near as there is space to stand.
     */
    public lookAt(place: FloorPoint, size: number, standing: FloorPoint = clampToFloor(this.layout, place)): void {
        const { heading } = this.view;
        if (this.currentMode === "fly") {
            const height = clamp(size, LOOK_HEIGHT, HIGHEST);
            const ahead = headingVector(heading);
            const back = height / Math.tan(LOOK_PITCH);
            const position = { x: place.x - ahead.x * back, z: place.z - ahead.z * back };
            this.flight = { position, height, heading, pitch: LOOK_PITCH };
            return;
        }
        const isApart = distanceBetween(standing, place) > 0;
        this.standAt({
            position: standing,
            heading: isApart ? Math.atan2(place.x - standing.x, place.z - standing.z) : heading,
            pitch: isApart ? TABLE_PITCH : 0,
        });
    }

    private standAt({ position, heading, pitch }: Omit<EyeView, "height">): void {
        const place = canStandAt(this.layout, position) ? position : clampToFloor(this.layout, position);
        this.walker.standAt(place, heading);
        this.walker.look(0, pitch);
    }
}
