import type { FlatVector } from "../motion/FlatSurface";

/** How quickly somebody on foot gathers speed, and how quickly they brake, in metres a second for each second. */
const PUSH = 6.5;
const BRAKE = 9;

/** The speed of somebody on foot a moment later, who has weight and cannot reach the speed they want at once. */
export function gatherSpeed(now: FlatVector, wanted: FlatVector, seconds: number): FlatVector {
    const [x, z] = [wanted.x - now.x, wanted.z - now.z];
    const missing = Math.hypot(x, z);
    const isBraking = Math.hypot(wanted.x, wanted.z) < Math.hypot(now.x, now.z);
    const most = (isBraking ? BRAKE : PUSH) * seconds;
    return missing <= most ? wanted : { x: now.x + (x / missing) * most, z: now.z + (z / missing) * most };
}

/** The same for somebody who follows a route, whose way is settled already. */
export function gatherPace(now: number, wanted: number, seconds: number): number {
    return Math.min(wanted, now + PUSH * seconds);
}
