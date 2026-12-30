import { Point } from "../Space";

/** What the parts of a character hang from. Each one moves as a whole. */
export const BONES = [
    "pelvis",
    "chest",
    "head",
    "leftUpperArm",
    "leftLowerArm",
    "rightUpperArm",
    "rightLowerArm",
    "leftThigh",
    "leftShin",
    "leftFoot",
    "rightThigh",
    "rightShin",
    "rightFoot",
] as const;
export type BoneName = (typeof BONES)[number];

/** How much each bone moves a spot, three at most. The shares add up to 1. */
export type BoneShares = readonly (readonly [bone: BoneName, share: number])[];

const HIPS = 0.94;
/**
 * Where the bones begin in the pose that characters are modelled in: upright, with arms and legs straight down and the
 * face toward +Z. In metres, with their right at +X.
 */
export const REST: Readonly<Record<BoneName, Point>> = {
    pelvis: { x: 0, y: HIPS, z: 0 },
    chest: { x: 0, y: HIPS + 0.47, z: 0 },
    head: { x: 0, y: HIPS + 0.67, z: 0 },
    leftUpperArm: { x: -0.19, y: HIPS + 0.47, z: 0 },
    leftLowerArm: { x: -0.19, y: HIPS + 0.18, z: 0 },
    rightUpperArm: { x: 0.19, y: HIPS + 0.47, z: 0 },
    rightLowerArm: { x: 0.19, y: HIPS + 0.18, z: 0 },
    leftThigh: { x: -0.095, y: HIPS, z: 0 },
    leftShin: { x: -0.095, y: HIPS - 0.45, z: 0 },
    leftFoot: { x: -0.095, y: HIPS - 0.88, z: 0 },
    rightThigh: { x: 0.095, y: HIPS, z: 0 },
    rightShin: { x: 0.095, y: HIPS - 0.45, z: 0 },
    rightFoot: { x: 0.095, y: HIPS - 0.88, z: 0 },
};

/** Goes over from one bone to the next one between two values, so that a joint bends without a gap. */
export function blend(from: BoneName, to: BoneName, share: number): BoneShares {
    const clamped = Math.min(1, Math.max(0, share));
    if (clamped === 0) {
        return [[from, 1]];
    }
    return clamped === 1
        ? [[to, 1]]
        : [
              [from, 1 - clamped],
              [to, clamped],
          ];
}
