/** The floor a station takes up, in metres. */
export type StationSpace =
    /** Rounded ends: `length` across the players' side, `depth` from them to the dealer. Equal sizes make it round. */
    | { readonly shape: "table"; readonly length: number; readonly depth: number }
    | { readonly shape: "cabinet"; readonly side: number };

/** How a station looks while nobody plays at it. Colours are written as `#RRGGBB`. */
export type StationModel =
    | { readonly type: "concierge-desk" }
    | { readonly type: "blackjack-table" }
    | { readonly type: "round-ended-table"; readonly felt: string }
    | { readonly type: "craps-table"; readonly felt: string }
    | { readonly type: "slot-machine"; readonly color: string }
    | { readonly type: "touch-slot"; readonly color: string }
    | { readonly type: "pool-table" }
    | { readonly type: "dartboard" }
    /** A small table with a board on it, for two who sit across from each other. */
    | { readonly type: "board-table"; readonly board: "crokinole" | "carrom" | "go" };

/** Where the stools of a station stand: along the player's side, on two sides across from each other, or nowhere. */
export type StationSeats = "row" | "across" | "none";

interface StationKind {
    /** What players call it. */
    readonly name: string;
    /** For its sign: what it is, and how a player wins. Three lines at most. */
    readonly description: string;
    readonly space: StationSpace;
    readonly model: StationModel;
    /** Left out, the stools stand in a row. */
    readonly seats?: StationSeats;
}

const CARD_TABLE = { shape: "table", length: 2.7, depth: 1.5 } as const;
const POKER_TABLE = { shape: "table", length: 3, depth: 1.6 } as const;
const CRAPS_TABLE = { shape: "table", length: 3.6, depth: 1.6 } as const;
const ROUND_DESK = { shape: "table", length: 3, depth: 3 } as const;
const CABINET = { shape: "cabinet", side: 0.8 } as const;
/** Rounded ends that take in the corners of a nine-foot table. */
const POOL_TABLE = { shape: "table", length: 3.9, depth: 1.7 } as const;
const BOARD_TABLE = { shape: "table", length: 1.3, depth: 1.1 } as const;

const KINDS = {
    concierge: {
        name: "Concierge",
        description: "Stop at the Cashier for free chips when you run low, or look up the rules of any game.",
        space: ROUND_DESK,
        model: { type: "concierge-desk" },
    },
    blackjack: {
        name: "Blackjack",
        description:
            "Draw cards to get closer to 21 than the dealer without going over. An Ace and a ten-value card on the deal is a blackjack, and pays extra.",
        space: CARD_TABLE,
        model: { type: "blackjack-table" },
    },
    baccarat: {
        name: "Baccarat",
        description:
            "Bet on which of two hands, Player or Banker, ends closer to nine, or on a tie. The cards are drawn by fixed rules, so the bet is your only choice.",
        space: CARD_TABLE,
        model: { type: "round-ended-table", felt: "#7A1F2B" },
    },
    craps: {
        name: "Craps",
        description:
            "Toss two dice yourself and bet on how they land. You win if you roll a 7 or 11 first, or if you roll your number again before a 7.",
        space: CRAPS_TABLE,
        model: { type: "craps-table", felt: "#1E5A46" },
        seats: "none",
    },
    "sic-bo": {
        name: "Sic Bo",
        description:
            "An old Chinese game of three dice under a glass dome. Bet on their total, on single numbers or on pairs and triples. You win if the dice show your bet.",
        space: CARD_TABLE,
        model: { type: "round-ended-table", felt: "#1F4E8C" },
    },
    "cho-han": {
        name: "Cho-Han",
        description:
            "A Japanese game with two dice hidden under a cup. Bet that their total is even, cho, or odd, han. You win if you called it.",
        space: CARD_TABLE,
        model: { type: "round-ended-table", felt: "#6B2A5E" },
    },
    holdem: {
        name: "Texas Hold'em",
        description:
            "Each player gets two cards of their own and shares five on the table. The best five-card hand wins the pot, or the last player left who has not folded.",
        space: POKER_TABLE,
        model: { type: "round-ended-table", felt: "#1F5F6B" },
    },
    "slots-classic": {
        name: "Lucky Atom",
        description:
            "Three reels and one line across the middle. Choose your stake and spin. You win when the symbols on the line match.",
        space: CABINET,
        model: { type: "slot-machine", color: "#D3262F" },
    },
    "slots-video": {
        name: "Starlight",
        description:
            "Five reels and twenty lines, all played on every spin. You win when matching symbols run along a line from the left. Starbursts pay anywhere.",
        space: CABINET,
        model: { type: "slot-machine", color: "#1E5BB8" },
    },
    "slots-touch": {
        name: "Neon Orbit",
        description:
            "A touch screen with five reels and twenty lines. Matching symbols along a line from the left win, and three moons anywhere win free spins.",
        space: CABINET,
        model: { type: "touch-slot", color: "#2A1F5C" },
    },
    pool: {
        name: "Pool",
        description:
            "Pot your balls with the cue ball, and the last one wins the frame. Play eight-ball, nine-ball or British blackball, against the computer or a friend.",
        space: POOL_TABLE,
        model: { type: "pool-table" },
        seats: "none",
    },
    darts: {
        name: "Darts",
        description:
            "Count down from 501 with three darts at a time. You win if you are the first to reach exactly 0, and your last dart is a double.",
        space: CABINET,
        model: { type: "dartboard" },
        seats: "none",
    },
    crokinole: {
        name: "Crokinole",
        description:
            "Flick wooden discs at the middle of a round board, and knock the other player's away. The hole in the middle scores 20.",
        space: BOARD_TABLE,
        model: { type: "board-table", board: "crokinole" },
        seats: "across",
    },
    carrom: {
        name: "Carrom",
        description:
            "Flick a striker to pocket your wooden men in the four corners of the board. You win if yours are gone first, with the red queen covered.",
        space: BOARD_TABLE,
        model: { type: "board-table", board: "carrom" },
        seats: "across",
    },
    go: {
        name: "Go",
        description:
            "Place black and white stones in turn to wall off parts of the board. You win if you hold more of it at the end.",
        space: BOARD_TABLE,
        model: { type: "board-table", board: "go" },
        seats: "across",
    },
} satisfies Record<string, StationKind>;

export type StationKindId = keyof typeof KINDS;

/** Every kind of station a map can hold. The kind of a station that is a game is that game's id. */
export const STATION_KINDS: Readonly<Record<StationKindId, StationKind>> = KINDS;

/** The games that a player can join others in. */
const ONLINE_GAMES: ReadonlySet<StationKindId> = new Set(["blackjack", "craps", "pool", "darts", "crokinole"]);

export function hasOnlineTables(kind: StationKindId): boolean {
    return ONLINE_GAMES.has(kind);
}

export function isStationKind(id: string): id is StationKindId {
    return Object.keys(KINDS).includes(id);
}
