import { timeToEnter, timeToFace, timeToReach, timeToReachInAir, WallFace } from "./ContactTimes";
import { Air, FlatPiece, FlatSurface, FlatVector, LEVEL, MotionEvent } from "./FlatSurface";
import { groupRound, hitGroup } from "./GroupHit";

// Read once, as in `ContactTimes`.
const { max, sqrt } = Math;

/** How much time one step stands for, in seconds. Changing it changes how every shot runs. */
export const STEP_SECONDS = 1 / 500;

/**
 * How often one piece can touch something in one step. Pieces that lie on each other on a slope would otherwise go on
 * bouncing for ever. One that gets this far waits where it is for the next step. No ball of a pool break needs half.
 */
const MOST_CONTACTS = 25;

/** Pieces may start this far inside each other, in metres, since their places are rounded too. */
const ROUNDING = 1e-9;

/**
 * What the cloth takes from a sliding ball's speed goes into its turning, two and a half times over, because of how a
 * solid ball's weight is spread.
 */
const TURN_SHARE = 2.5;
/** How much of its sideways turning a ball gives to a cushion, and how much it keeps of it. */
const SIDE_BITE = 0.35;
const SIDE_KEPT = 0.6;
/** A ball that would bounce up more slowly than this, in metres a second, stays down. */
const SOFTEST_HOP = 0.12;

/** Something that does not move and that a piece bounces off as if it were a round post. The ends of walls are posts. */
interface Post {
    readonly x: number;
    readonly z: number;
    readonly radius: number;
    readonly bounce: number;
    readonly source: { readonly kind: "wall"; readonly wall: number } | { readonly kind: "peg"; readonly peg: number };
}

interface Face extends WallFace {
    readonly bounce: number;
    readonly wall: number;
}

/**
 * A piece on its way. Between two contacts it runs straight at one speed, its drift. On a surface with a pull, that is
 * its average speed for the rest of the step, which brings it exactly where the pull would.
 */
interface Runner {
    readonly radius: number;
    readonly mass: number;
    x: number;
    z: number;
    /** Its speed when it set off from (`legX`, `legZ`), `legStart` into the step. */
    speedX: number;
    speedZ: number;
    legX: number;
    legZ: number;
    legStart: number;
    driftX: number;
    driftZ: number;
    contacts: number;
    isInPlay: boolean;
    rollX: number;
    rollZ: number;
    side: number;
    /** Whether it is off the surface. Only then do the next four mean anything. */
    isUp: boolean;
    y: number;
    speedY: number;
    legY: number;
    driftY: number;
}

type Contact = { readonly time: number } & (
    | { readonly kind: "none" }
    | { readonly kind: "pieces"; readonly first: number; readonly second: number }
    | { readonly kind: "face"; readonly piece: number; readonly face: Face }
    | { readonly kind: "post"; readonly piece: number; readonly post: Post }
    | { readonly kind: "pocket"; readonly piece: number; readonly pocket: number }
    | { readonly kind: "landing" | "left"; readonly piece: number }
);

/**
 * Moves balls and discs over a flat surface, one fixed step at a time. Within a step it goes from each contact to the
 * next, so that nothing is ever jumped over, however fast it is.
 *
 * Where a surface has air over it, balls can hop. Nothing about height is worked out for a ball that lies on the
 * surface, so a shot without a hop gives the same result with or without air.
 *
 * The same start always gives the same shot, to the last digit, in every browser and on the server. So it uses only
 * arithmetic that every one of them rounds alike: no sines, powers or `Math.hypot`.
 */
export class FlatMotion {
    private readonly pull: FlatVector;
    private readonly isLevel: boolean;
    /** Null where pieces do not turn. */
    private readonly grip: number | null;
    private readonly air: Air | null;
    private readonly runners: readonly Runner[];
    private readonly faces: readonly Face[];
    private readonly posts: readonly Post[];
    private steps = 0;

    /** Throws for pieces that lie inside each other, and for numbers that make no sense. */
    constructor(
        private readonly surface: FlatSurface,
        pieces: readonly FlatPiece[],
    ) {
        checkSurface(surface);
        checkPieces(pieces, surface.air !== undefined);
        this.pull = surface.pull;
        this.isLevel = surface.pull.x === LEVEL.x && surface.pull.z === LEVEL.z;
        this.grip = surface.grip ?? null;
        this.air = surface.air ?? null;
        this.runners = pieces.map(({ position, velocity, radius, mass, spin, lift }) => ({
            radius,
            mass,
            x: position.x,
            z: position.z,
            speedX: velocity.x,
            speedZ: velocity.z,
            legX: position.x,
            legZ: position.z,
            legStart: 0,
            driftX: 0,
            driftZ: 0,
            contacts: 0,
            isInPlay: true,
            rollX: spin?.roll.x ?? velocity.x,
            rollZ: spin?.roll.z ?? velocity.z,
            side: spin?.side ?? 0,
            isUp: lift !== undefined,
            y: lift?.height ?? 0,
            speedY: lift?.speed ?? 0,
            legY: 0,
            driftY: 0,
        }));
        this.faces = surface.walls.map(({ from, to, bounce }, wall) => {
            const length = lengthOf(to.x - from.x, to.z - from.z);
            const [alongX, alongZ] = [(to.x - from.x) / length, (to.z - from.z) / length];
            return { fromX: from.x, fromZ: from.z, alongX, alongZ, length, bounce, wall };
        });
        this.posts = [
            ...surface.walls.flatMap(({ from, to, bounce }, wall) =>
                [from, to].map(({ x, z }) => ({ x, z, radius: 0, bounce, source: { kind: "wall", wall } as const })),
            ),
            ...surface.pegs.map(({ position: { x, z }, radius, bounce }, peg) => ({
                x,
                z,
                radius,
                bounce,
                source: { kind: "peg", peg } as const,
            })),
        ];
    }

    /** The pieces as they are now, in the order they were given. Null for one that dropped into a pocket. */
    public get pieces(): readonly (FlatPiece | null)[] {
        return this.runners.map((runner) => {
            const { x, z, speedX, speedZ, radius, mass, isInPlay, rollX, rollZ, side, isUp, y, speedY } = runner;
            const piece = { position: { x, z }, velocity: { x: speedX, z: speedZ }, radius, mass };
            const spin = this.grip === null ? {} : { spin: { roll: { x: rollX, z: rollZ }, side } };
            const lift = isUp ? { lift: { height: y, speed: speedY } } : {};
            return isInPlay ? { ...piece, ...spin, ...lift } : null;
        });
    }

    public get seconds(): number {
        return this.steps * STEP_SECONDS;
    }

    /** Whether nothing will move any more. On a surface with a pull, that is once every piece has dropped. */
    public get isAtRest(): boolean {
        return this.runners.every(
            ({ isInPlay, isUp, speedX, speedZ, rollX, rollZ }) =>
                !isInPlay ||
                (this.isLevel &&
                    !isUp &&
                    speedX === 0 &&
                    speedZ === 0 &&
                    // A ball that stands still but turns is about to move.
                    (this.grip === null || (rollX === 0 && rollZ === 0))),
        );
    }

    /** Moves everything on by one step, and tells what happened in it. */
    public step(): readonly MotionEvent[] {
        const events: MotionEvent[] = [];
        for (const runner of this.runners) {
            runner.contacts = 0;
            this.startLeg(runner, 0);
        }
        for (let contact = this.findNext(0); contact.kind !== "none"; contact = this.findNext(contact.time)) {
            for (const runner of this.runners) {
                place(runner, contact.time);
            }
            events.push(this.resolve(contact));
        }
        for (const runner of this.runners) {
            this.endLeg(runner, STEP_SECONDS);
            if (!runner.isUp && (this.grip === null || !slide(runner, this.grip * STEP_SECONDS))) {
                this.slowDown(runner);
            }
        }
        this.steps++;
        return events;
    }

    /** Runs until everything rests, or until `limitSeconds` have passed since the start. */
    public run(limitSeconds: number): readonly MotionEvent[] {
        const events: MotionEvent[] = [];
        while (!this.isAtRest && this.seconds < limitSeconds) {
            events.push(...this.step());
        }
        return events;
    }

    private findNext(now: number): Contact {
        const { runners, faces, posts, surface } = this;
        const left = STEP_SECONDS - now;
        let soonest = left;
        let next: Contact = { kind: "none", time: STEP_SECONDS };
        for (let i = 0; i < runners.length; i++) {
            const a = runners[i];
            if (!a.isInPlay) {
                continue;
            }
            for (let j = i + 1; j < runners.length; j++) {
                const b = runners[j];
                if (b.isInPlay) {
                    const time =
                        a.isUp || b.isUp
                            ? timeInAir(a, b)
                            : timeToReach(
                                  b.x - a.x,
                                  b.z - a.z,
                                  b.driftX - a.driftX,
                                  b.driftZ - a.driftZ,
                                  a.radius + b.radius,
                              );
                    if (time < soonest) {
                        soonest = time;
                        next = { kind: "pieces", time: now + time, first: i, second: j };
                    }
                }
            }
            if (a.isUp && this.air !== null) {
                const landing = a.driftY < 0 ? max(0, a.y / -a.driftY) : Infinity;
                if (landing < soonest) {
                    soonest = landing;
                    next = { kind: "landing", time: now + landing, piece: i };
                }
                if (a.y >= this.air.wallHeight) {
                    const leaving = timeToLeave(a, this.air);
                    if (leaving < soonest) {
                        soonest = leaving;
                        next = { kind: "left", time: now + leaving, piece: i };
                    }
                    continue;
                }
            }
            if (a.driftX === 0 && a.driftZ === 0) {
                continue;
            }
            for (const face of faces) {
                const time = timeToFace(a.x, a.z, a.driftX, a.driftZ, face, a.radius);
                if (time < soonest) {
                    soonest = time;
                    next = { kind: "face", time: now + time, piece: i, face };
                }
            }
            for (const post of posts) {
                const time = timeToReach(a.x - post.x, a.z - post.z, a.driftX, a.driftZ, a.radius + post.radius);
                if (time < soonest) {
                    soonest = time;
                    next = { kind: "post", time: now + time, piece: i, post };
                }
            }
            for (let pocket = 0; pocket < surface.pockets.length; pocket++) {
                const { position, radius, fastest } = surface.pockets[pocket];
                if (fastest !== undefined && lengthOf(a.speedX, a.speedZ) > fastest) {
                    continue;
                }
                const time = timeToEnter(a.x - position.x, a.z - position.z, a.driftX, a.driftZ, radius);
                if (time < soonest) {
                    soonest = time;
                    next = { kind: "pocket", time: now + time, piece: i, pocket };
                }
            }
        }
        return next;
    }

    private resolve(contact: Exclude<Contact, { kind: "none" }>): MotionEvent {
        const { runners } = this;
        const atSeconds = this.seconds + contact.time;
        switch (contact.kind) {
            case "pieces": {
                const { first, second } = contact;
                this.hitEachOther(runners[first], runners[second], contact.time);
                return { atSeconds, kind: "pieces", first, second };
            }
            case "face": {
                const { piece, face } = contact;
                const runner = runners[piece];
                const { fromX, fromZ, alongX, alongZ } = face;
                const side = alongX * (runner.z - fromZ) - alongZ * (runner.x - fromX) < 0 ? -1 : 1;
                this.bounceOff(runner, -alongZ * side, alongX * side, face.bounce, contact.time);
                return { atSeconds, kind: "wall", piece, wall: face.wall };
            }
            case "post": {
                const { piece, post } = contact;
                const runner = runners[piece];
                const [awayX, awayZ] = [runner.x - post.x, runner.z - post.z];
                const distance = lengthOf(awayX, awayZ);
                this.bounceOff(runner, awayX / distance, awayZ / distance, post.bounce, contact.time);
                return { atSeconds, piece, ...post.source };
            }
            case "pocket": {
                const { piece, pocket } = contact;
                runners[piece].isInPlay = false;
                return { atSeconds, kind: "pocket", piece, pocket };
            }
            case "landing": {
                this.land(runners[contact.piece], contact.time);
                return { atSeconds, kind: "landing", piece: contact.piece };
            }
            case "left": {
                const runner = runners[contact.piece];
                this.endLeg(runner, contact.time);
                runner.isInPlay = false;
                const { x, z, y, speedX, speedZ, speedY } = runner;
                return {
                    atSeconds,
                    kind: "left",
                    piece: contact.piece,
                    position: { x, z },
                    velocity: { x: speedX, z: speedZ },
                    lift: { height: y, speed: speedY },
                };
            }
        }
    }

    private hitEachOther(a: Runner, b: Runner, now: number): void {
        if (a.isUp || b.isUp) {
            this.hitInAir(a, b, now);
            return;
        }
        // On a slope, pieces lie on each other for good, and the pull would press the group again and again.
        const lying = this.air === null ? this.runners : this.runners.filter(({ isUp }) => !isUp);
        const group = this.isLevel ? groupRound(a, b, lying) : [];
        if (group.length > 2) {
            hitGroup(group, this.surface.pieceBounce);
            for (const runner of group) {
                this.startLeg(runner, now);
            }
            return;
        }
        const distance = lengthOf(b.x - a.x, b.z - a.z);
        const [towardX, towardZ] = [(b.x - a.x) / distance, (b.z - a.z) / distance];
        this.endLeg(a, now);
        this.endLeg(b, now);
        const closing = (a.speedX - b.speedX) * towardX + (a.speedZ - b.speedZ) * towardZ;
        if (closing > 0) {
            const push = ((1 + this.surface.pieceBounce) * closing) / (a.mass + b.mass);
            a.speedX -= push * b.mass * towardX;
            a.speedZ -= push * b.mass * towardZ;
            b.speedX += push * a.mass * towardX;
            b.speedZ += push * a.mass * towardZ;
        }
        this.startLeg(a, now);
        this.startLeg(b, now);
    }

    /** One ball or both are off the surface. A ball that is pushed into it springs back from it. */
    private hitInAir(a: Runner, b: Runner, now: number): void {
        const [x, y, z] = [b.x - a.x, heightOf(b) - heightOf(a), b.z - a.z];
        const distance = sqrt(x * x + y * y + z * z);
        const [towardX, towardY, towardZ] = [x / distance, y / distance, z / distance];
        this.endLeg(a, now);
        this.endLeg(b, now);
        const closing =
            (a.speedX - b.speedX) * towardX + (a.speedY - b.speedY) * towardY + (a.speedZ - b.speedZ) * towardZ;
        if (closing > 0) {
            const push = ((1 + this.surface.pieceBounce) * closing) / (a.mass + b.mass);
            const { bounce } = this.air!;
            shove(a, -push * b.mass, towardX, towardY, towardZ, bounce);
            shove(b, push * a.mass, towardX, towardY, towardZ, bounce);
        }
        this.startLeg(a, now);
        this.startLeg(b, now);
    }

    /** Throws a ball that came down back up, or leaves it lying. The harder it comes down, the more the cloth grips. */
    private land(runner: Runner, now: number): void {
        const { gravity, bounce } = this.air!;
        this.endLeg(runner, now);
        const down = max(0, -runner.speedY);
        const up = down * bounce;
        runner.y = 0;
        runner.isUp = up >= SOFTEST_HOP;
        runner.speedY = runner.isUp ? up : 0;
        if (this.grip !== null) {
            slide(runner, (this.grip / gravity) * (down + runner.speedY));
        }
        this.startLeg(runner, now);
    }

    /** @param outX The unit direction from what was hit to the piece. */
    private bounceOff(runner: Runner, outX: number, outZ: number, bounce: number, now: number): void {
        this.endLeg(runner, now);
        const closing = -(runner.speedX * outX + runner.speedZ * outZ);
        if (closing > 0) {
            runner.speedX += (1 + bounce) * closing * outX;
            runner.speedZ += (1 + bounce) * closing * outZ;
            this.turnOff(runner, outX, outZ, bounce);
        }
        this.startLeg(runner, now);
        // The pull may press the piece against what it hit. Then it slides along it.
        const pressing = -(runner.driftX * outX + runner.driftZ * outZ);
        if (pressing > 0) {
            runner.driftX += pressing * outX;
            runner.driftZ += pressing * outZ;
        }
    }

    /** A cushion turns a ball's roll back with it, and takes its side as a push along the rail. */
    private turnOff(runner: Runner, outX: number, outZ: number, bounce: number): void {
        const rolling = -(runner.rollX * outX + runner.rollZ * outZ);
        if (rolling > 0) {
            runner.rollX += (1 + bounce) * rolling * outX;
            runner.rollZ += (1 + bounce) * rolling * outZ;
        }
        const push = SIDE_BITE * runner.side;
        runner.speedX += push * outZ;
        runner.speedZ -= push * outX;
        runner.side *= SIDE_KEPT;
    }

    private startLeg(runner: Runner, now: number): void {
        const left = STEP_SECONDS - now;
        runner.contacts++;
        const isWaiting = isStuck(runner);
        runner.legX = runner.x;
        runner.legZ = runner.z;
        runner.legStart = now;
        runner.driftX = isWaiting ? 0 : runner.speedX + (this.pull.x * left) / 2;
        runner.driftZ = isWaiting ? 0 : runner.speedZ + (this.pull.z * left) / 2;
        if (runner.isUp) {
            runner.legY = runner.y;
            runner.driftY = isWaiting ? 0 : runner.speedY - (this.air!.gravity * left) / 2;
        }
    }

    /**
     * Brings a piece's speed up to date with the way it has come. What the pull adds to the square of its speed depends
     * only on how far it moved along the pull, so no energy ever comes from nowhere.
     */
    private endLeg(runner: Runner, now: number): void {
        place(runner, now);
        if (runner.isUp && !isStuck(runner)) {
            runner.speedY -= this.air!.gravity * (now - runner.legStart);
        }
        const { x: pullX, z: pullZ } = this.pull;
        const whole = STEP_SECONDS - runner.legStart;
        if (!runner.isInPlay || whole <= 0 || this.isLevel) {
            return;
        }
        const { speedX, speedZ } = runner;
        const share = (2 * (now - runner.legStart)) / whole;
        const nextX = speedX + (runner.driftX - speedX) * share;
        const nextZ = speedZ + (runner.driftZ - speedZ) * share;
        const gained = 2 * (pullX * (runner.x - runner.legX) + pullZ * (runner.z - runner.legZ));
        const wanted = max(0, speedX * speedX + speedZ * speedZ + gained);
        const size = lengthOf(nextX, nextZ);
        const scale = size === 0 ? 0 : sqrt(wanted) / size;
        runner.speedX = nextX * scale;
        runner.speedZ = nextZ * scale;
    }

    private slowDown(runner: Runner): void {
        const speed = lengthOf(runner.speedX, runner.speedZ);
        const lost = this.surface.friction * STEP_SECONDS;
        const share = speed <= lost ? 0 : (speed - lost) / speed;
        runner.speedX *= share;
        runner.speedZ *= share;
        runner.rollX *= share;
        runner.rollZ *= share;
    }
}

/**
 * Lets the cloth bring a ball's speed and its turning together. False if it rolls already.
 * @param lost How much speed the cloth can take from it.
 */
function slide(runner: Runner, lost: number): boolean {
    const slipX = runner.speedX - runner.rollX;
    const slipZ = runner.speedZ - runner.rollZ;
    const slip = lengthOf(slipX, slipZ);
    if (slip > lost * (1 + TURN_SHARE)) {
        runner.speedX -= (lost * slipX) / slip;
        runner.speedZ -= (lost * slipZ) / slip;
        runner.rollX += (TURN_SHARE * lost * slipX) / slip;
        runner.rollZ += (TURN_SHARE * lost * slipZ) / slip;
        return true;
    }
    runner.speedX = runner.rollX = (TURN_SHARE * runner.speedX + runner.rollX) / (1 + TURN_SHARE);
    runner.speedZ = runner.rollZ = (TURN_SHARE * runner.speedZ + runner.rollZ) / (1 + TURN_SHARE);
    return false;
}

/** Pushes a ball along a unit direction. The surface throws one that lies on it back up, or stops it. */
function shove(runner: Runner, push: number, x: number, y: number, z: number, bounce: number): void {
    runner.speedX += push * x;
    runner.speedY += push * y;
    runner.speedZ += push * z;
    if (runner.isUp) {
        return;
    }
    if (runner.speedY < 0) {
        runner.speedY *= -bounce;
    }
    runner.isUp = runner.speedY >= SOFTEST_HOP;
    if (!runner.isUp) {
        runner.speedY = 0;
    }
}

/** Whether a piece has touched so much in this step that it waits for the next one. */
function isStuck({ contacts }: Runner): boolean {
    return contacts > MOST_CONTACTS + 1;
}

function heightOf({ isUp, y, radius }: Runner): number {
    return isUp ? y + radius : radius;
}

function timeInAir(a: Runner, b: Runner): number {
    const [riseA, riseB] = [a.isUp ? a.driftY : 0, b.isUp ? b.driftY : 0];
    return timeToReachInAir(
        { x: b.x - a.x, y: heightOf(b) - heightOf(a), z: b.z - a.z },
        { x: b.driftX - a.driftX, y: riseB - riseA, z: b.driftZ - a.driftZ },
        a.radius + b.radius,
    );
}

/** How long until a ball's middle passes over the edge, or Infinity. */
function timeToLeave({ x, z, driftX, driftZ }: Runner, { halfLength, halfWidth }: Air): number {
    const along = (from: number, speed: number, half: number): number =>
        speed === 0 ? Infinity : max(0, ((speed > 0 ? half : -half) - from) / speed);
    const [timeX, timeZ] = [along(x, driftX, halfLength), along(z, driftZ, halfWidth)];
    return timeX < timeZ ? timeX : timeZ;
}

function place(runner: Runner, now: number): void {
    if (runner.isInPlay) {
        if (runner.isUp) {
            runner.y = max(0, runner.legY + runner.driftY * (now - runner.legStart));
        }
        runner.x = runner.legX + runner.driftX * (now - runner.legStart);
        runner.z = runner.legZ + runner.driftZ * (now - runner.legStart);
    }
}

function lengthOf(x: number, z: number): number {
    return sqrt(x * x + z * z);
}

function checkSurface({ friction, grip = 0, pull, pieceBounce, walls, pegs, pockets, air }: FlatSurface): void {
    const bounces = [pieceBounce, ...walls.map(({ bounce }) => bounce), ...pegs.map(({ bounce }) => bounce)];
    const isSound =
        Number.isFinite(friction) &&
        friction >= 0 &&
        Number.isFinite(grip) &&
        grip >= 0 &&
        isPlace(pull) &&
        bounces.every((bounce) => bounce >= 0 && bounce <= 1) &&
        walls.every(({ from, to }) => isPlace(from) && isPlace(to) && lengthOf(to.x - from.x, to.z - from.z) > 0) &&
        [...pegs, ...pockets].every(({ position, radius }) => isPlace(position) && isSize(radius)) &&
        (air === undefined || isAirSound(air));
    if (!isSound) {
        throw new RangeError("This surface cannot be played on.");
    }
}

function isAirSound({ gravity, bounce, wallHeight, halfLength, halfWidth }: Air): boolean {
    // A ball that kept all its speed would hop for ever.
    return [gravity, wallHeight, halfLength, halfWidth].every(isSize) && bounce >= 0 && bounce < 1;
}

/** @param hasAir Whether pieces may be off the surface. */
function checkPieces(pieces: readonly FlatPiece[], hasAir: boolean): void {
    pieces.forEach(({ position, velocity, radius, mass, spin, lift }, index) => {
        const isLiftSound =
            lift === undefined || (hasAir && Number.isFinite(lift.speed) && lift.height >= 0 && lift.height < Infinity);
        const isSpinSound = spin === undefined || (isPlace(spin.roll) && Number.isFinite(spin.side));
        if (
            !isPlace(position) ||
            !isPlace(velocity) ||
            !isSize(radius) ||
            !isSize(mass) ||
            !isSpinSound ||
            !isLiftSound
        ) {
            throw new RangeError(`Piece ${index} has a number that makes no sense.`);
        }
        const inside = pieces
            .slice(0, index)
            .findIndex((other) => distanceBetween(pieces[index], other) < radius + other.radius - ROUNDING);
        if (inside >= 0) {
            throw new RangeError(`Pieces ${inside} and ${index} lie inside each other.`);
        }
    });
}

function distanceBetween(a: FlatPiece, b: FlatPiece): number {
    const [x, z] = [a.position.x - b.position.x, a.position.z - b.position.z];
    if (a.lift === undefined && b.lift === undefined) {
        return lengthOf(x, z);
    }
    const y = (a.lift?.height ?? 0) + a.radius - (b.lift?.height ?? 0) - b.radius;
    return sqrt(x * x + y * y + z * z);
}

function isPlace({ x, z }: FlatVector): boolean {
    return Number.isFinite(x) && Number.isFinite(z);
}

function isSize(value: number): boolean {
    return Number.isFinite(value) && value > 0;
}
