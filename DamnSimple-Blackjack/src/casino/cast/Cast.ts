/** Every character that a player can be, with its name. An id is never used again for another one: choices are saved. */
export const CHARACTER_NAMES = {
    "high-roller": "High Roller",
    "pit-boss": "Pit Boss",
    "card-shark": "Card Shark",
    songbird: "Songbird",
    rancher: "Rancher",
    regular: "Regular",
    tourist: "Tourist",
    mannequin: "Mannequin",
} as const;
export type CharacterId = keyof typeof CHARACTER_NAMES;
export const CHARACTER_IDS = Object.keys(CHARACTER_NAMES) as readonly CharacterId[];
/** For everybody who has not chosen. */
const STARTERS = CHARACTER_IDS.filter((id) => id !== "mannequin");

export function isCharacterId(id: unknown): id is CharacterId {
    return CHARACTER_IDS.some((known) => known === id);
}

/** @param random From 0 up to 1. */
export function drawCharacter(random: number): CharacterId {
    return STARTERS[Math.floor(random * STARTERS.length)];
}

/** What is known of somebody else's looks. */
export interface OtherPlayer {
    /** The same for them on every visit. */
    readonly look: number;
    /** What they say they are, which this version of the game may not know. */
    readonly character?: string | null;
}

export function characterOfPlayer({ look, character }: OtherPlayer): CharacterId {
    return isCharacterId(character) ? character : STARTERS[look % STARTERS.length];
}

/** Finds who sits at a place of the player's table, by the number of their seat. */
type SeatReader = (seatIndex: number) => OtherPlayer | null;

/** Who is which character, on the floor and at the tables. */
export class Cast {
    private readSeat: SeatReader | null = null;

    constructor(public own: CharacterId) {}

    /** @param readSeat Null at a table without other people. */
    public sitDown(readSeat: SeatReader | null): void {
        this.readSeat = readSeat;
    }

    /** Which character has a seat at the player's table. The computer's players never look like the player does. */
    public at(seatIndex: number, isMe: boolean): CharacterId {
        if (isMe) {
            return this.own;
        }
        const other = this.readSeat?.(seatIndex) ?? null;
        if (other !== null) {
            return characterOfPlayer(other);
        }
        const others = STARTERS.filter((id) => id !== this.own);
        return others[seatIndex % others.length];
    }
}

/** The cast of the page. There is only one player on it. */
export const cast = new Cast(STARTERS[0]);
