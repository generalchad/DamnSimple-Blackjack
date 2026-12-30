export type SlotSymbol =
    | "atom"
    | "bar1"
    | "bar2"
    | "bar3"
    | "bell"
    | "blank"
    | "boomerang"
    | "cherry"
    | "comet"
    | "jukebox"
    | "martini"
    | "moon"
    | "planet"
    | "plum"
    | "rocket"
    | "saucer"
    | "starburst"
    | "wild";

/** What a run or a number of symbols pays, as a multiple of the stake, by how many there are. */
export type PaysByCount = Readonly<Record<number, number>>;

/** A win for a run of matching symbols from the first reel. A wild is a symbol that several wins accept. */
export interface LineWinRule {
    readonly name: string;
    readonly accepts: readonly SlotSymbol[];
    /** Multiples of the stake on one line. */
    readonly pays: PaysByCount;
}

/** A win for symbols showing anywhere on the reels. */
export interface ScatterRule {
    readonly symbol: SlotSymbol;
    /** Multiples of the whole stake. */
    readonly pays: PaysByCount;
}

/** Spins that cost nothing, won with the scatter symbol. They play the stake that won them. */
export interface FreeSpinRule {
    /** How many spins a number of scatter symbols wins. During free spins it wins more of them. */
    readonly awards: PaysByCount;
    /** A free spin pays this many times as much. */
    readonly multiplier: number;
}

export interface SlotMachine {
    readonly id: "slots-classic" | "slots-video" | "slots-touch";
    readonly name: string;
    /** The symbols on each reel, in the order they pass a row. The last is followed by the first. */
    readonly reels: ReadonlyArray<readonly SlotSymbol[]>;
    /** How many symbols of each reel show. */
    readonly rows: number;
    /** The row each line crosses on each reel, counted from the top. Every line is always played. */
    readonly lines: ReadonlyArray<readonly number[]>;
    readonly lineWins: readonly LineWinRule[];
    readonly scatter: ScatterRule | null;
    readonly freeSpins: FreeSpinRule | null;
    /** The most chips a player can stake on a spin, for all lines together. Any whole number from 1 up to it will do. */
    readonly mostStakeChips: number;
}

/** A machine with real wheels and a handle. The other one is a touch screen. */
export interface MechanicalSlot extends SlotMachine {
    readonly id: "slots-classic" | "slots-video";
}

const MOST_STAKE_CHIPS = 500;

function strip(symbols: string): SlotSymbol[] {
    return symbols.split(" ") as SlotSymbol[];
}

const CLASSIC_REELS = [
    strip(
        "atom blank blank bar1 rocket bar3 bar2 blank blank bar1 cherry blank bar2 blank bar1 bar3 " +
            "rocket blank blank bar1 cherry bar2 blank blank blank rocket bar3 bar1 bar2 blank bar1 cherry",
    ),
    strip(
        "atom bar2 bar1 blank cherry rocket bar1 bar2 blank blank bar3 blank cherry bar1 blank bar2 " +
            "atom blank bar1 blank bar3 rocket cherry bar2 blank bar1 blank blank cherry blank blank bar3",
    ),
    strip(
        "atom bar2 blank bar1 cherry rocket blank bar2 blank bar1 bar3 blank cherry blank bar1 bar2 " +
            "blank blank blank bar1 bar3 rocket cherry bar2 blank bar1 blank blank cherry blank bar1 bar3",
    ),
];

/** Three reels and one line across the middle. The atom is wild for everything except cherries. */
export const CLASSIC_SLOT: MechanicalSlot = {
    id: "slots-classic",
    name: "Lucky Atom",
    reels: CLASSIC_REELS,
    rows: 3,
    lines: [[1, 1, 1]],
    lineWins: [
        { name: "atom", accepts: ["atom"], pays: { 3: 1000 } },
        { name: "rocket", accepts: ["rocket", "atom"], pays: { 3: 100 } },
        { name: "bar3", accepts: ["bar3", "atom"], pays: { 3: 50 } },
        { name: "bar2", accepts: ["bar2", "atom"], pays: { 3: 20 } },
        { name: "bar1", accepts: ["bar1", "atom"], pays: { 3: 10 } },
        { name: "anyBar", accepts: ["bar1", "bar2", "bar3", "atom"], pays: { 3: 3 } },
        { name: "cherry", accepts: ["cherry"], pays: { 1: 2, 2: 5, 3: 15 } },
    ],
    scatter: null,
    freeSpins: null,
    mostStakeChips: MOST_STAKE_CHIPS,
};

const VIDEO_REELS = [
    strip(
        "rocket boomerang bell cherry martini starburst bell plum plum saucer jukebox boomerang bell cherry plum martini " +
            "rocket boomerang bell cherry jukebox starburst saucer bell cherry martini boomerang plum cherry plum saucer jukebox",
    ),
    strip(
        "atom bell boomerang martini plum rocket boomerang cherry plum jukebox saucer bell martini cherry boomerang starburst " +
            "atom bell plum martini jukebox rocket boomerang cherry plum bell saucer martini cherry cherry jukebox starburst",
    ),
    strip(
        "atom cherry plum saucer jukebox rocket bell boomerang cherry martini starburst boomerang plum plum saucer jukebox " +
            "atom bell cherry boomerang martini rocket bell plum cherry jukebox starburst saucer boomerang plum martini bell",
    ),
    strip(
        "atom plum cherry saucer boomerang rocket bell martini plum jukebox starburst martini cherry cherry saucer boomerang " +
            "atom bell plum martini jukebox rocket bell cherry plum boomerang starburst saucer martini cherry jukebox bell",
    ),
    strip(
        "rocket boomerang plum cherry saucer starburst bell martini plum boomerang jukebox cherry bell plum martini saucer " +
            "rocket boomerang cherry plum jukebox starburst bell martini cherry saucer boomerang plum bell cherry martini jukebox",
    ),
];

/** Five reels and twenty lines. The atom, on the middle three reels, is wild for every line win. */
export const VIDEO_SLOT: MechanicalSlot = {
    id: "slots-video",
    name: "Starlight",
    reels: VIDEO_REELS,
    rows: 3,
    lines: [
        [1, 1, 1, 1, 1],
        [0, 0, 0, 0, 0],
        [2, 2, 2, 2, 2],
        [0, 1, 2, 1, 0],
        [2, 1, 0, 1, 2],
        [0, 0, 1, 2, 2],
        [2, 2, 1, 0, 0],
        [1, 0, 0, 0, 1],
        [1, 2, 2, 2, 1],
        [1, 0, 1, 2, 1],
        [1, 2, 1, 0, 1],
        [0, 1, 1, 1, 0],
        [2, 1, 1, 1, 2],
        [0, 1, 0, 1, 0],
        [2, 1, 2, 1, 2],
        [1, 1, 0, 1, 1],
        [1, 1, 2, 1, 1],
        [0, 0, 2, 0, 0],
        [2, 2, 0, 2, 2],
        [0, 2, 2, 2, 0],
    ],
    lineWins: [
        { name: "rocket", accepts: ["rocket", "atom"], pays: { 3: 60, 4: 300, 5: 1500 } },
        { name: "saucer", accepts: ["saucer", "atom"], pays: { 3: 40, 4: 150, 5: 600 } },
        { name: "jukebox", accepts: ["jukebox", "atom"], pays: { 3: 30, 4: 100, 5: 400 } },
        { name: "martini", accepts: ["martini", "atom"], pays: { 3: 25, 4: 60, 5: 250 } },
        { name: "boomerang", accepts: ["boomerang", "atom"], pays: { 3: 20, 4: 50, 5: 200 } },
        { name: "bell", accepts: ["bell", "atom"], pays: { 3: 12, 4: 30, 5: 120 } },
        { name: "plum", accepts: ["plum", "atom"], pays: { 3: 10, 4: 25, 5: 100 } },
        { name: "cherry", accepts: ["cherry", "atom"], pays: { 3: 5, 4: 20, 5: 75 } },
    ],
    scatter: { symbol: "starburst", pays: { 3: 2, 4: 10, 5: 100 } },
    freeSpins: null,
    mostStakeChips: MOST_STAKE_CHIPS,
};

const TOUCH_REELS = [
    strip(
        "cherry martini boomerang jukebox rocket saucer cherry martini boomerang comet jukebox cherry planet rocket boomerang martini cherry jukebox " +
            "saucer comet boomerang moon cherry martini jukebox planet cherry boomerang martini comet jukebox cherry boomerang saucer planet comet",
    ),
    strip(
        "moon boomerang cherry martini saucer comet jukebox boomerang wild cherry martini rocket planet boomerang jukebox comet saucer cherry " +
            "moon boomerang martini jukebox planet comet cherry boomerang wild saucer martini jukebox rocket boomerang cherry comet planet jukebox",
    ),
    strip(
        "cherry martini boomerang jukebox comet planet cherry martini boomerang wild rocket jukebox comet planet boomerang martini cherry saucer " +
            "jukebox saucer boomerang comet martini cherry planet jukebox boomerang wild cherry moon martini planet boomerang jukebox comet rocket",
    ),
    strip(
        "boomerang moon jukebox cherry saucer martini rocket boomerang wild jukebox cherry comet martini saucer planet boomerang cherry jukebox " +
            "comet moon martini planet boomerang cherry jukebox saucer wild martini comet boomerang cherry jukebox rocket planet martini comet",
    ),
    strip(
        "martini rocket rocket jukebox cherry boomerang comet martini saucer cherry planet boomerang jukebox comet cherry martini planet boomerang " +
            "jukebox cherry saucer martini comet boomerang moon cherry jukebox planet martini cherry boomerang comet saucer jukebox cherry boomerang",
    ),
];

/** The touch screen machine: twenty lines, wilds on the middle three reels, and moons that win free spins. */
export const TOUCH_SLOT: SlotMachine = {
    id: "slots-touch",
    name: "Neon Orbit",
    reels: TOUCH_REELS,
    rows: 3,
    lines: VIDEO_SLOT.lines,
    lineWins: [
        { name: "rocket", accepts: ["rocket", "wild"], pays: { 3: 60, 4: 250, 5: 1000 } },
        { name: "saucer", accepts: ["saucer", "wild"], pays: { 3: 40, 4: 125, 5: 500 } },
        { name: "planet", accepts: ["planet", "wild"], pays: { 3: 30, 4: 100, 5: 300 } },
        { name: "comet", accepts: ["comet", "wild"], pays: { 3: 25, 4: 75, 5: 250 } },
        { name: "martini", accepts: ["martini", "wild"], pays: { 3: 15, 4: 40, 5: 125 } },
        { name: "jukebox", accepts: ["jukebox", "wild"], pays: { 3: 12, 4: 30, 5: 100 } },
        { name: "boomerang", accepts: ["boomerang", "wild"], pays: { 3: 12, 4: 25, 5: 75 } },
        { name: "cherry", accepts: ["cherry", "wild"], pays: { 3: 9, 4: 20, 5: 60 } },
    ],
    scatter: { symbol: "moon", pays: { 3: 2, 4: 10, 5: 50 } },
    freeSpins: { awards: { 3: 8, 4: 12, 5: 20 }, multiplier: 2 },
    mostStakeChips: MOST_STAKE_CHIPS,
};

const MECHANICAL_SLOTS: readonly MechanicalSlot[] = [CLASSIC_SLOT, VIDEO_SLOT];

/** Whether a spin of this machine can cost this many chips. */
export function takesStake({ mostStakeChips }: SlotMachine, chips: number): boolean {
    return Number.isInteger(chips) && chips >= 1 && chips <= mostStakeChips;
}

/** The mechanical machine that a station of the casino floor is, by the id they share. */
export function findMechanicalSlot(id: string): MechanicalSlot {
    const machine = MECHANICAL_SLOTS.find((candidate) => candidate.id === id);
    if (machine === undefined) {
        throw new RangeError(`There is no mechanical slot machine called ${id}.`);
    }
    return machine;
}
