import type { OnlineConnectionStatus } from "../game/TableSession";
import type { TableMessage } from "./StatusStrip";

/** One player of a match, for the panel at the top of the screen. */
export interface PlayerLine {
    readonly name: string;
    /** How they stand, in a few words, such as "Solids · 3 left". */
    readonly score: string;
    readonly isOnTurn: boolean;
}

/** What a player's hands can do on a board, besides pressing on the board itself. */
export interface BoardControls {
    /** What the big button does, such as "Shoot". */
    readonly act: string;
    readonly canAct: boolean;
    /** Signs for the four small buttons, which do what the arrow keys do. */
    readonly arrows: Readonly<Record<ArrowWay, string>>;
    /** Whether they walk for as long as they are held, in place of moving something by small steps. */
    readonly areStrides?: boolean;
    /** One more button that only this game has, or null. */
    readonly extra: string | null;
    /** How far the cue is pulled back, from 0 to 1. Null for a game without a power bar. */
    readonly power: number | null;
    /** Where the cue strikes the ball, from -1 to 1 each way. Null for a game in which that does not matter. */
    readonly spin: SpinView | null;
    /** How far the cue is pulled back, from 0 to 1, for a game in which the player pushes it through by hand. */
    readonly stroke?: number | null;
    /** Where the player looks from, for a game that they walk about in. */
    readonly view?: {
        readonly isAbove: boolean;
        readonly isOutside: boolean;
        /** What the button for the view from above says, and what it says then, if a game has another such view. */
        readonly names?: readonly [change: string, back: string];
    };
}

export interface SpinView {
    readonly right: number;
    readonly up: number;
    /** How far the back of the cue is raised, from 0 to 1. */
    readonly raise: number;
    /** The name of the spin, and what it does. */
    readonly texts: readonly [string, string];
}

export type ArrowWay = "left" | "right" | "down" | "up";

/** `right` and `up` are -1, 0 or 1. */
export type BoardCommand =
    /** The arrow keys and the small buttons. A key that is held for a while goes faster. */
    | { readonly action: "move"; readonly right: number; readonly up: number; readonly isFast: boolean }
    /** The keys W, A, S and D. */
    | { readonly action: "nudge"; readonly right: number; readonly up: number }
    | { readonly action: "act" | "extra" }
    | { readonly action: "pull"; readonly power: number }
    /** The arrow buttons of a player who walks. Both are 0 when they let go. */
    | { readonly action: "walk"; readonly right: number; readonly up: number }
    /** A hand on the cue. `y` is how far down it is, and `wholePull` how far down a whole pull goes. */
    | { readonly action: "grip"; readonly y: number; readonly wholePull: number; readonly timeMs: number }
    | { readonly action: "stroke"; readonly y: number; readonly timeMs: number }
    | { readonly action: "ungrip" }
    /** Goes down over the cue, or stands up again. */
    | { readonly action: "lean" }
    | { readonly action: "look"; readonly from: "above" | "outside" }
    /** Lets go of the power bar. */
    | { readonly action: "letGo" }
    | { readonly action: "spin"; readonly right: number; readonly up: number }
    /** Raises the back of the cue: to a share of the whole way, or by one step up or down. */
    | { readonly action: "raise"; readonly share: number }
    | { readonly action: "tilt"; readonly up: number };

export type MatchCommand = BoardCommand | { readonly action: "main" | "players" | "rules" | "leave" | "openMap" };

export interface MatchView {
    readonly players: readonly PlayerLine[];
    readonly message: TableMessage;
    /** The message without what counts down, for a screen reader. */
    readonly news: string;
    readonly main: { readonly label: string; readonly canPress: boolean };
    /** Null while the player cannot do anything on the board. */
    readonly controls: BoardControls | null;
    /** Whether the game has a power bar. The board leaves room for it all the time, so that it never jumps aside. */
    readonly hasPowerBar: boolean;
    readonly connection: OnlineConnectionStatus | null;
}

/** The shares of the screen that the panels cover, from each side. */
export interface ScreenCover {
    readonly top: number;
    readonly bottom: number;
    readonly right: number;
}
