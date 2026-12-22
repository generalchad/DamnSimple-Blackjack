/** How strongly a button calls for attention. The UI decides what each tone looks like. */
export type ActionTone = "primary" | "danger" | "caution" | "special" | "neutral" | "quiet";

/** The amounts a player may pick for an action such as a poker raise, in chips. */
export interface RaiseRange {
    readonly min: number;
    readonly max: number;
    readonly step: number;
}

/** One button in a station's action column. */
export interface StationActionDescriptor<Command extends string = string> {
    /** Which button this is. It keeps its place, key and tone while its label and command change. */
    readonly id: string;
    /** What pressing it does now. */
    readonly command: Command;
    readonly label: string;
    /** The letter that presses it, in upper case. */
    readonly key: string;
    readonly tone: ActionTone;
    readonly isVisible: boolean;
    readonly isEnabled: boolean;
    /** Set when the action needs an amount. */
    readonly raiseRange?: RaiseRange;
}

/** A place on the felt that takes a bet. */
export interface BetZoneDescriptor {
    readonly id: string;
    /** The smallest bet the zone takes, in chips. */
    readonly minBet: number;
    /** What the zone holds when the player sits down, in chips. */
    readonly openingBet: number;
}

/** Chips on each zone, by zone id. A zone that is missing holds nothing. */
export type ZoneBets = Readonly<Record<string, number>>;

/**
 * What every game on the casino floor offers its panels. It describes the buttons and the
 * betting places as data, so one column and one betting panel serve every game.
 */
export interface CasinoStationSession<Command extends string = string> {
    getBetZones(): readonly BetZoneDescriptor[];
    /** Keeps the game's copy of the bets in step with the betting panel. */
    setBets(bets: ZoneBets): void;
    /**
     * Every button the game can show, top to bottom, hidden ones included so the rest hold still.
     * @param isAnimating Whether cards or chips are still moving on the table.
     */
    getActions(isAnimating: boolean): readonly StationActionDescriptor<Command>[];
    performAction(command: Command): void;
}
