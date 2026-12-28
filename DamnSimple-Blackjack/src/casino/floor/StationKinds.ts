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
    | { readonly type: "slot-machine"; readonly color: string };

interface StationKind {
    /** What players call it. */
    readonly name: string;
    /** For its sign: what it is, and how a player wins. Three lines at most. */
    readonly description: string;
    readonly space: StationSpace;
    readonly model: StationModel;
}

const CARD_TABLE = { shape: "table", length: 2.7, depth: 1.5 } as const;
const POKER_TABLE = { shape: "table", length: 3, depth: 1.6 } as const;
const CRAPS_TABLE = { shape: "table", length: 3.6, depth: 1.6 } as const;
const ROUND_DESK = { shape: "table", length: 3, depth: 3 } as const;
const CABINET = { shape: "cabinet", side: 0.8 } as const;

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
        model: { type: "round-ended-table", felt: "#1E5A46" },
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
} satisfies Record<string, StationKind>;

export type StationKindId = keyof typeof KINDS;

/** Every kind of station a map can hold. The kind of a station that is a game is that game's id. */
export const STATION_KINDS: Readonly<Record<StationKindId, StationKind>> = KINDS;

/** The games that a player can join others in. */
const ONLINE_GAMES: ReadonlySet<StationKindId> = new Set(["blackjack", "craps"]);

export function hasOnlineTables(kind: StationKindId): boolean {
    return ONLINE_GAMES.has(kind);
}

export function isStationKind(id: string): id is StationKindId {
    return Object.keys(KINDS).includes(id);
}
