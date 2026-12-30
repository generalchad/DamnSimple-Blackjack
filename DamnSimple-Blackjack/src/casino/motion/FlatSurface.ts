/** A spot, a speed or a pull on a flat surface, in metres and seconds. */
export interface FlatVector {
    readonly x: number;
    readonly z: number;
}

/** The pull on a surface that is level. */
export const LEVEL: FlatVector = { x: 0, z: 0 };

/** A ball or a disc. Both move as a circle, seen from above. */
export interface FlatPiece {
    readonly position: FlatVector;
    readonly velocity: FlatVector;
    readonly radius: number;
    /** Only how heavy pieces are beside each other matters, so any unit will do. */
    readonly mass: number;
    /** How a ball turns, on a surface with grip. Left out, it rolls as fast as it moves. */
    readonly spin?: BallSpin;
    /** How it is off the surface, where that has `air`. Left out, it lies on the surface. */
    readonly lift?: Lift;
}

export interface Lift {
    /** From the surface to the lowest point of the ball, in metres. */
    readonly height: number;
    /** Upwards, in metres a second. */
    readonly speed: number;
}

/** What happens to balls that leave the surface. */
export interface Air {
    /** How much speed they gain downwards each second. */
    readonly gravity: number;
    /** The share of its speed that a ball keeps when it lands. */
    readonly bounce: number;
    /** A ball that is at least this high passes over walls, pegs and pockets. */
    readonly wallHeight: number;
    /** Half the length, along X, and half the width. A ball that passes over this edge is gone. */
    readonly halfLength: number;
    readonly halfWidth: number;
}

/** Both are the speed at the ball's rim, in metres a second. */
export interface BallSpin {
    /** The way the ball would go if it rolled without sliding. More than its speed is follow, and less is draw. */
    readonly roll: FlatVector;
    /** Turning about the upright, clockwise as seen from above. It shows when the ball meets a cushion. */
    readonly side: number;
}

/** A thin straight cushion or rail, solid from both sides. */
export interface FlatWall {
    readonly from: FlatVector;
    readonly to: FlatVector;
    /** The share of its speed that a piece keeps when it hits head on, from 0 to 1. */
    readonly bounce: number;
}

export interface FlatPeg {
    readonly position: FlatVector;
    readonly radius: number;
    /** As for a wall. */
    readonly bounce: number;
}

/** A hole. A piece drops as soon as its middle is over the edge. */
export interface FlatPocket {
    readonly position: FlatVector;
    readonly radius: number;
    /** A piece that is faster than this skims over a shallow hole. Left out, the hole takes every piece. */
    readonly fastest?: number;
}

export interface FlatSurface {
    /** How much speed a moving piece loses each second. */
    readonly friction: number;
    /** How much speed the cloth takes from a ball that slides, each second, until it rolls. Discs have none. */
    readonly grip?: number;
    /** The speed that every piece gains each second: `LEVEL`, or down the slope of a pachinko machine. */
    readonly pull: FlatVector;
    /** The share of their speed that two pieces keep when they hit head on, from 0 to 1. */
    readonly pieceBounce: number;
    readonly walls: readonly FlatWall[];
    readonly pegs: readonly FlatPeg[];
    readonly pockets: readonly FlatPocket[];
    /** Left out, nothing ever leaves the surface. */
    readonly air?: Air;
}

/** What happened, in order. Pieces, walls, pegs and pockets are named by their place in the lists they came from. */
export type MotionEvent = { readonly atSeconds: number } & (
    | { readonly kind: "pieces"; readonly first: number; readonly second: number }
    | { readonly kind: "wall"; readonly piece: number; readonly wall: number }
    | { readonly kind: "peg"; readonly piece: number; readonly peg: number }
    | { readonly kind: "pocket"; readonly piece: number; readonly pocket: number }
    | { readonly kind: "landing"; readonly piece: number }
    /** It flew over the edge. The rest says how, for whoever wants to show where it falls. */
    | {
          readonly kind: "left";
          readonly piece: number;
          readonly position: FlatVector;
          readonly velocity: FlatVector;
          readonly lift: Lift;
      }
);
