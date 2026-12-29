import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { StationKindId } from "../../casino/floor/StationKinds";
import type { MatchEngine, MatchLevel } from "../../core/Match";
import type { RuleSet } from "../../core/RuleOptions";
import type { ShownMove } from "../../games/MatchSession";
import type { Pose } from "../../multiplayer/MatchProtocol";
import type { BoardCommand, BoardControls, ScreenCover } from "../../ui/MatchView";
import type { KeyPress } from "../../ui/Shortcuts";
import type { FloorKit } from "../floor/FloorKit";

export interface BoardHooks<Move> {
    /** The player made their move. */
    onMove(move: Move): void;
    /** The controls changed. */
    onChange(): void;
}

/** Somebody at a board where people can be seen. */
export interface BoardPerson {
    readonly seatId: string;
    readonly seatIndex: number;
    /** Their number in the match, or null while they are not in one. */
    readonly player: number | null;
    readonly isMe: boolean;
    /** How well the computer plays that moves for them now, or null for a person. */
    readonly level: MatchLevel | null;
}

/** What a board has besides if the players walk round it and see each other. */
export interface BoardCompany<State, Move> {
    /** Says who is at the table. */
    seat(people: readonly BoardPerson[]): void;
    /** Shows what somebody else is doing. */
    takePose(seatId: string, pose: Pose): void;
    /** What the player is doing, for the others to see. */
    readonly pose: Pose;
    /**
     * Hears that a move was made. True if the board has shown it since the player at it made it, so that nobody
     * waits for the table's answer to see their own shot.
     */
    confirm(move: ShownMove<State, Move>): boolean;
    /** Whether the board uses a key that was pressed. */
    takesKey(press: KeyPress): boolean;
}

/** The table of one game, with everything on it and the player's hand. */
export interface MatchBoard<State, Move, Rules> {
    readonly camera: UniversalCamera;
    /** What the player can do. It counts only on their turn. */
    readonly controls: BoardControls;
    /** What the player has to do now, if it is not plain, or null. */
    readonly task: string | null;
    /** Whether a move is still being shown. */
    readonly isMoving: boolean;
    /** Null or missing for a board that everybody looks at from their seat. */
    readonly company?: BoardCompany<State, Move>;
    /** Says which player of the match looks at the board, or null for somebody who only watches. */
    setPlayer(player: number | null): void;
    /** Shows a match that stands still, or the board before the first one. */
    show(state: State | null, rules: Rules): void;
    /** Starts to show a move. The board then stands as after it. */
    play(move: ShownMove<State, Move>, rules: Rules): void;
    /** Shows at once how the move ends. */
    finish(): void;
    /**
     * Gives the player the board for their move, or takes it away. A board with company also takes commands in
     * between, because its players walk about and look all the time.
     */
    setOpen(isOpen: boolean): void;
    run(command: BoardCommand): void;
    update(seconds: number, cover: ScreenCover): void;
}

/** How a player is called, such as "You" or "Seat 2". */
export interface PlayerName {
    readonly name: string;
    readonly isMe: boolean;
}

/** Everything that the shared scene needs to know about a game that is played as a match. */
export interface MatchGame<State extends object, Move extends object, Rules extends RuleSet<Rules>> {
    readonly kind: StationKindId;
    readonly engine: MatchEngine<State, Move, Rules>;
    describeRules(rules: Rules): readonly string[];
    /** What the last move did, for the sign at the top, or null when the board shows it well enough. */
    describeMove(state: State, players: readonly PlayerName[], rules: Rules): string | null;
    /** How a player stands, in a few words. */
    scoreOf(state: State, player: number, rules: Rules): string;
    /** @param kit A kit whose root stands on the floor under the station, with the player on its +Z side. */
    createBoard(kit: FloorKit, hooks: BoardHooks<Move>): MatchBoard<State, Move, Rules>;
}
