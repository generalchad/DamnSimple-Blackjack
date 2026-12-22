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
    readonly space: StationSpace;
    readonly model: StationModel;
}

const CARD_TABLE = { shape: "table", length: 2.7, depth: 1.5 } as const;
const POKER_TABLE = { shape: "table", length: 3, depth: 1.6 } as const;
const ROUND_DESK = { shape: "table", length: 3, depth: 3 } as const;
const CABINET = { shape: "cabinet", side: 0.8 } as const;

const KINDS = {
    concierge: { name: "Concierge", space: ROUND_DESK, model: { type: "concierge-desk" } },
    blackjack: { name: "Blackjack", space: CARD_TABLE, model: { type: "blackjack-table" } },
    baccarat: { name: "Baccarat", space: CARD_TABLE, model: { type: "round-ended-table", felt: "#7A1F2B" } },
    "sic-bo": { name: "Sic Bo", space: CARD_TABLE, model: { type: "round-ended-table", felt: "#1F4E8C" } },
    "cho-han": { name: "Cho-Han", space: CARD_TABLE, model: { type: "round-ended-table", felt: "#6B2A5E" } },
    holdem: { name: "Texas Hold'em", space: POKER_TABLE, model: { type: "round-ended-table", felt: "#1F5F6B" } },
    "slots-classic": { name: "Lucky 7", space: CABINET, model: { type: "slot-machine", color: "#D3262F" } },
    "slots-video": { name: "Starlight", space: CABINET, model: { type: "slot-machine", color: "#1E5BB8" } },
} satisfies Record<string, StationKind>;

export type StationKindId = keyof typeof KINDS;

/** Every kind of station a map can hold. The kind of a station that is a game is that game's id. */
export const STATION_KINDS: Readonly<Record<StationKindId, StationKind>> = KINDS;

export function isStationKind(id: string): id is StationKindId {
    return Object.keys(KINDS).includes(id);
}
