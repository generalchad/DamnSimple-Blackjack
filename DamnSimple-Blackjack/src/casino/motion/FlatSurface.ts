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
}

export interface FlatSurface {
    /** How much speed a moving piece loses each second. */
    readonly friction: number;
    /** The speed that every piece gains each second: `LEVEL`, or down the slope of a pachinko machine. */
    readonly pull: FlatVector;
    /** The share of their speed that two pieces keep when they hit head on, from 0 to 1. */
    readonly pieceBounce: number;
    readonly walls: readonly FlatWall[];
    readonly pegs: readonly FlatPeg[];
    readonly pockets: readonly FlatPocket[];
}

/** What happened, in order. Pieces, walls, pegs and pockets are named by their place in the lists they came from. */
export type MotionEvent = { readonly atSeconds: number } & (
    | { readonly kind: "pieces"; readonly first: number; readonly second: number }
    | { readonly kind: "wall"; readonly piece: number; readonly wall: number }
    | { readonly kind: "peg"; readonly piece: number; readonly peg: number }
    | { readonly kind: "pocket"; readonly piece: number; readonly pocket: number }
);
