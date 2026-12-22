import { FloorStation } from "./FloorLayout";

/** What players call each kind of station, by its `gameId`. */
const NAMES: Readonly<Record<string, string>> = {
    concierge: "Concierge",
    blackjack: "Blackjack",
    baccarat: "Baccarat",
    "sic-bo": "Sic Bo",
    "cho-han": "Cho-Han",
    holdem: "Texas Hold'em",
    "slots-classic": "Lucky 7",
    "slots-video": "Starlight",
};

export function stationName({ gameId }: FloorStation): string {
    const name = NAMES[gameId];
    if (name === undefined) {
        throw new Error(`A ${gameId} station has no name.`);
    }
    return name;
}
