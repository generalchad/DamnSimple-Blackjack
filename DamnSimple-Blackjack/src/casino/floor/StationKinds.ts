/** The floor a station takes up, in metres. */
export type StationSpace =
    /** Rounded ends: `length` across the players' side, `depth` from them to the dealer. Equal sizes make it round. */
    | { readonly shape: "table"; readonly length: number; readonly depth: number }
    /**
     * Square corners: `width` across the players' side, `depth` away from them, and how high it stands. It can
     * only stand square to the axes.
     */
    | { readonly shape: "box"; readonly width: number; readonly depth: number; readonly height: number };

export type CueTableKind = "three-cushion" | "snooker" | "bar-billiards";
export type PaintedBoardKind =
    | "chess"
    | "draughts"
    | "backgammon"
    | "mancala"
    | "nine-mens-morris"
    | "pachisi"
    | "xiangqi"
    | "shogi"
    | "mahjong"
    | "shove-hapenny"
    | "cribbage"
    | "gin-rummy"
    | "hearts"
    | "spades"
    | "dominoes"
    | "liars-dice"
    | "shut-the-box";
export type FloorGameKind =
    "bowling" | "skee-ball" | "air-hockey" | "shuffleboard" | "cornhole" | "mini-golf" | "ring-the-bull";

/** How a station looks while nobody plays at it. Colours are written as `#RRGGBB`. */
export type StationModel =
    | { readonly type: "concierge-desk" }
    | { readonly type: "blackjack-table" }
    | { readonly type: "round-ended-table"; readonly felt: string }
    | { readonly type: "slot-machine"; readonly color: string }
    | { readonly type: "pool-table" }
    | { readonly type: "dartboard" }
    /** A small table with a board on it, for two who sit across from each other. */
    | { readonly type: "board-table"; readonly board: "crokinole" | "carrom" | "go" }
    /** The still models of games that cannot be played yet. */
    | { readonly type: "cue-table"; readonly game: CueTableKind }
    | { readonly type: "painted-board"; readonly game: PaintedBoardKind }
    | { readonly type: "floor-game"; readonly game: FloorGameKind };

/** Where the stools of a station stand: along the player's side, on two sides or all four, or nowhere. */
export type StationSeats = "row" | "across" | "four" | "none";

interface StationKind {
    /** What players call it. */
    readonly name: string;
    /** For its sign: what it is, and how a player wins. Three lines at most. */
    readonly description: string;
    readonly space: StationSpace;
    readonly model: StationModel;
    /** Left out, the stools stand in a row. */
    readonly seats?: StationSeats;
    /** The floor that players need who do not sit, in metres: all round it, or only in front. */
    readonly clear?: { readonly side: "round" | "front"; readonly metres: number };
    /** What one of several is called. Left out, it is a table. */
    readonly unit?: "Machine" | "Lane" | "Board" | "Course";
}

export const CABINET_HEIGHT = 1.9;

const CARD_TABLE = { shape: "table", length: 2.7, depth: 1.5 } as const;
const POKER_TABLE = { shape: "table", length: 3, depth: 1.6 } as const;
const CRAPS_TABLE = { shape: "table", length: 3.6, depth: 1.6 } as const;
const ROUND_DESK = { shape: "table", length: 3, depth: 3 } as const;
const CABINET = { shape: "box", width: 0.8, depth: 0.8, height: CABINET_HEIGHT } as const;
/** Rounded ends that take in the corners of a nine-foot table. */
const POOL_TABLE = { shape: "table", length: 3.9, depth: 1.7 } as const;
const BOARD_TABLE = { shape: "table", length: 1.3, depth: 1.1 } as const;
const TABLE_FOR_FOUR = { shape: "table", length: 1.5, depth: 1.5 } as const;
/** For a cue, and for the player behind it. */
const ROOM_FOR_CUE = { side: "round", metres: 1.6 } as const;
const ROOM_TO_THROW = { side: "front", metres: 2.6 } as const;
const ROOM_TO_WALK = { side: "round", metres: 1 } as const;

const KINDS = {
    concierge: {
        name: "Concierge",
        description: "Stop at the Cashier for free chips when you run low, or look up the rules of any game.",
        space: ROUND_DESK,
        model: { type: "concierge-desk" },
        seats: "none",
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
        unit: "Machine",
    },
    "slots-video": {
        name: "Starlight",
        description:
            "Five reels and twenty lines, all played on every spin. You win when matching symbols run along a line from the left. Starbursts pay anywhere.",
        space: CABINET,
        model: { type: "slot-machine", color: "#1E5BB8" },
        unit: "Machine",
    },
    pool: {
        name: "Pool",
        description:
            "Pot your balls with the cue ball, and the last one wins the frame. Play eight-ball, nine-ball or British blackball, against the computer or a friend.",
        space: POOL_TABLE,
        model: { type: "pool-table" },
        seats: "none",
        clear: ROOM_FOR_CUE,
    },
    darts: {
        name: "Darts",
        description:
            "Count down from 501 with three darts at a time. You win if you are the first to reach exactly 0, and your last dart is a double.",
        space: CABINET,
        model: { type: "dartboard" },
        seats: "none",
        clear: ROOM_TO_THROW,
        unit: "Board",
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
    bowling: {
        name: "Bowling",
        description:
            "Roll a ball down the lane at ten pins. Knock them all down with one ball for a strike. The highest score after ten frames wins.",
        space: { shape: "box", width: 3.6, depth: 19.4, height: 0.3 },
        model: { type: "floor-game", game: "bowling" },
        seats: "none",
        clear: { side: "front", metres: 4.5 },
        unit: "Lane",
    },
    "skee-ball": {
        name: "Skee-Ball",
        description:
            "Roll nine balls up the lane and into the rings. The smaller the ring, the more it scores. The highest score wins.",
        space: { shape: "box", width: 0.9, depth: 3.2, height: 1.9 },
        model: { type: "floor-game", game: "skee-ball" },
        seats: "none",
        clear: { side: "front", metres: 2 },
        unit: "Lane",
    },
    "air-hockey": {
        name: "Air Hockey",
        description:
            "Hit a puck across a cushion of air and into the other player's goal. The first to seven goals wins.",
        space: { shape: "box", width: 1.4, depth: 2.6, height: 0.9 },
        model: { type: "floor-game", game: "air-hockey" },
        seats: "none",
        clear: ROOM_TO_WALK,
    },
    shuffleboard: {
        name: "Shuffleboard",
        description:
            "Slide weights down a long, polished table. The ones farthest down it score, if they stay on. The first to 15 wins.",
        space: { shape: "box", width: 6.7, depth: 0.9, height: 0.9 },
        model: { type: "floor-game", game: "shuffleboard" },
        seats: "none",
        clear: ROOM_TO_WALK,
    },
    "three-cushion": {
        name: "Three-Cushion",
        description:
            "Your cue ball must touch three cushions before it hits the second of the other two balls. Each time it does, you score a point.",
        space: { shape: "table", length: 3.9, depth: 1.9 },
        model: { type: "cue-table", game: "three-cushion" },
        seats: "none",
        clear: ROOM_FOR_CUE,
    },
    snooker: {
        name: "Snooker",
        description:
            "Pot a red ball, then a colour, and keep going for as long as you can. The most points when the table is clear wins the frame.",
        space: { shape: "table", length: 4.4, depth: 2.3 },
        model: { type: "cue-table", game: "snooker" },
        seats: "none",
        clear: ROOM_FOR_CUE,
    },
    "bar-billiards": {
        name: "Bar Billiards",
        description:
            "A British pub game. Play every ball from the same end into holes in the table, but keep the little mushrooms standing.",
        space: { shape: "table", length: 2.2, depth: 1.2 },
        model: { type: "cue-table", game: "bar-billiards" },
        seats: "none",
        clear: ROOM_FOR_CUE,
    },
    "ring-the-bull": {
        name: "Ring the Bull",
        description:
            "Swing a ring on a string so that it catches the hook in the bull's nose. It is one of the oldest games in British pubs.",
        space: CABINET,
        model: { type: "floor-game", game: "ring-the-bull" },
        seats: "none",
        clear: ROOM_TO_THROW,
        unit: "Board",
    },
    "shove-hapenny": {
        name: "Shove Ha'penny",
        description:
            "Push old coins up a board with the flat of your hand. You win if you are the first to get three into each of its nine beds.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "shove-hapenny" },
        seats: "across",
    },
    cornhole: {
        name: "Cornhole",
        description:
            "Toss beanbags at a sloping board. One on the board scores 1, and one through the hole scores 3. The first to 21 wins.",
        space: { shape: "box", width: 9.5, depth: 1.6, height: 0.3 },
        model: { type: "floor-game", game: "cornhole" },
        seats: "none",
        clear: ROOM_TO_WALK,
    },
    "mini-golf": {
        name: "Mini Golf",
        description:
            "Putt a ball round bends, over humps and past a windmill. The player who needs the fewest strokes for all the holes wins.",
        space: { shape: "box", width: 12, depth: 6, height: 0.3 },
        model: { type: "floor-game", game: "mini-golf" },
        seats: "none",
        clear: ROOM_TO_WALK,
        unit: "Course",
    },
    chess: {
        name: "Chess",
        description:
            "Two armies of sixteen pieces, each kind with moves of its own. You win if you attack the other king and it cannot get away.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "chess" },
        seats: "across",
    },
    draughts: {
        name: "Draughts",
        description:
            "Slide your men across the dark squares and jump over the other player's to take them. Reach the far side to crown a king.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "draughts" },
        seats: "across",
    },
    backgammon: {
        name: "Backgammon",
        description:
            "Race fifteen pieces round the board by the roll of two dice. You win if you are the first to take all of yours off.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "backgammon" },
        seats: "across",
    },
    mancala: {
        name: "Mancala",
        description:
            "Scoop up the seeds from one of your pits and drop them one by one round the board. You win if you have more at the end.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "mancala" },
        seats: "across",
    },
    "nine-mens-morris": {
        name: "Nine Men's Morris",
        description:
            "Put three of your men in a line to take one of the other player's. You win if they have only two left, or cannot move.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "nine-mens-morris" },
        seats: "across",
    },
    pachisi: {
        name: "Pachisi",
        description:
            "An old Indian race on a cross of cloth, for two teams. You win if your team is the first to bring all its pieces home.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "pachisi" },
        seats: "across",
    },
    xiangqi: {
        name: "Xiangqi",
        description:
            "Chinese chess, with a river across the board and cannons that jump. You win if the other general cannot get away.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "xiangqi" },
        seats: "across",
    },
    shogi: {
        name: "Shogi",
        description:
            "Japanese chess. The pieces you take join your side, and you can drop them back on the board. Trap the other king to win.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "shogi" },
        seats: "across",
    },
    mahjong: {
        name: "Mahjong",
        description:
            "Four players draw and throw away tiles. You win if you are the first to make four sets and a pair.",
        space: TABLE_FOR_FOUR,
        model: { type: "painted-board", game: "mahjong" },
        seats: "four",
    },
    cribbage: {
        name: "Cribbage",
        description:
            "Score for pairs, runs and cards that make fifteen, and move your pegs up the board. The first to 121 wins.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "cribbage" },
        seats: "across",
    },
    "gin-rummy": {
        name: "Gin Rummy",
        description:
            "Collect runs and sets of three or more cards. When your other cards count 10 or less, you can end the hand.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "gin-rummy" },
        seats: "across",
    },
    hearts: {
        name: "Hearts",
        description:
            "Take turns to play a card, and try not to win any hearts or the queen of spades. The lowest score wins.",
        space: TABLE_FOR_FOUR,
        model: { type: "painted-board", game: "hearts" },
        seats: "four",
    },
    spades: {
        name: "Spades",
        description:
            "Two teams of two say how many tricks they will win, and then try to. Spades beat every other suit.",
        space: TABLE_FOR_FOUR,
        model: { type: "painted-board", game: "spades" },
        seats: "four",
    },
    dominoes: {
        name: "Dominoes",
        description:
            "Lay your tiles end to end so that the numbers match. You win the round if you are the first to lay them all.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "dominoes" },
        seats: "across",
    },
    "liars-dice": {
        name: "Liar's Dice",
        description:
            "Everybody hides five dice under a cup and says what is under all of them together. Call a bluff, or be caught in one.",
        space: TABLE_FOR_FOUR,
        model: { type: "painted-board", game: "liars-dice" },
        seats: "four",
    },
    "shut-the-box": {
        name: "Shut the Box",
        description:
            "Roll two dice and shut tiles that add up to the same total. You win if the tiles you leave open count the least.",
        space: BOARD_TABLE,
        model: { type: "painted-board", game: "shut-the-box" },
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
