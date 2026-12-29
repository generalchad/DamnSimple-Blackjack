import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import { MatchLevel } from "../../core/Match";
import type { RuleSet } from "../../core/RuleOptions";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import type { GamePlace } from "../../games/GameFiles";
import type { MatchSession, ShownMove } from "../../games/MatchSession";
import { SoloMatchSession } from "../../games/SoloMatchSession";
import { Pose, POSE_MS } from "../../multiplayer/MatchProtocol";
import type { MatchViews } from "../../multiplayer/Protocol";
import { OnlineMatchSession } from "../../online/OnlineMatchSession";
import { ConfirmDialog } from "../../ui/factories/DialogFactory";
import type { ModalDialog } from "../../ui/factories/ModalDialog";
import { openChangeableRules } from "../../ui/GameRulesDialog";
import type { HudHost } from "../../ui/HudHost";
import { openAbsence, openPlayers } from "../../ui/MatchDialogs";
import { matchMessage, nameOfSeat } from "../../ui/MatchMessages";
import { MatchUI } from "../../ui/MatchUI";
import type { MatchCommand, PlayerLine } from "../../ui/MatchView";
import type { KeyPress } from "../../ui/Shortcuts";
import { browserRandomInt } from "../../utils/browserRandomInt";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { FloorKit } from "../floor/FloorKit";
import type { FloorSeat, StationScene } from "../StationScene";
import type { MatchBoard, MatchGame, PlayerName } from "./MatchBoard";

/** The longest moment to show in one frame, so that a slow one does not skip a move. */
const MAX_STEP_SECONDS = 0.1;
const NOTICE_SECONDS = 4;
/** How often what counts down is written anew. */
const CLOCK_SECONDS = 0.25;
/** Somebody who stands still is shown to the others again after this long, for those who have just come. */
const SAME_POSE_SECONDS = 2;
/** The computer that plays for somebody who is away is an easy one. */
const STAND_IN_LEVEL: MatchLevel = "easy";

/** A table on the casino floor where a match is played, against the computer or online. Every such game shares it. */
export class MatchScene<
    State extends object,
    Move extends object,
    Rules extends RuleSet<Rules>,
> implements StationScene {
    private readonly kit: FloorKit;
    private readonly hud: HudHost;
    private readonly seat: FloorSeat;
    private readonly session: MatchSession<State, Move, Rules>;
    private readonly board: MatchBoard<State, Move, Rules>;
    private readonly ui: MatchUI;
    /** Moves that were made while another one was being shown. */
    private waiting: ShownMove<State, Move>[] = [];
    /** The match as the board has it, which can be some moves behind the session. */
    private shown: State | null;
    private notice: { readonly text: string; seconds: number } | null = null;
    private clockSeconds = 0;
    /** What the others were last shown of the player, and how long ago. */
    private shownPose: { readonly pose: Pose; seconds: number } | null = null;
    private dialog: ModalDialog | null = null;
    /** The absence that the player was last asked about, so that each one is asked about once. */
    private askedAbout: string | null = null;

    constructor(
        private readonly game: MatchGame<State, Move, Rules>,
        { scene, hud, onOpenSettings, options: { floorSeat, onlineClient, onReturnToSolo } }: GamePlace,
    ) {
        if (floorSeat === undefined) {
            throw new Error("A match is played only on the casino floor.");
        }
        this.seat = floorSeat;
        this.hud = hud;
        this.session =
            onlineClient === undefined
                ? new SoloMatchSession(game.engine, new CasinoWalletStorage(), browserRandomInt, {
                      setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
                      clearTimeout: (handle) => window.clearTimeout(handle as number),
                      now: () => Date.now(),
                  })
                : new OnlineMatchSession(game.engine, onlineClient.as<MatchViews>());
        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        this.kit.moveTo({ x, y: 0, z, rotationY });
        this.board = game.createBoard(this.kit, {
            onMove: (move) => this.makeMove(move),
            onChange: () => this.refresh(),
        });
        this.ui = new MatchUI(
            hud,
            (command) => this.run(command),
            (press) => this.takesKey(press),
            onOpenSettings,
            onReturnToSolo,
        );
        this.shown = this.session.state;

        const frames = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(frames) });
        this.session.listen({
            onChange: () => this.follow(),
            onMove: (move) => this.takeMove(move),
            onRestore: () => this.restore(),
            onRefuse: (message) => this.beRefused(message),
            onPose: (seatId, pose) => this.board.company?.takePose(seatId, pose),
        });
        this.restore();
        this.update(0);
    }

    private get isSolo(): boolean {
        return this.session.connection === null;
    }

    /** Whether the board is behind the session. */
    private get isBehind(): boolean {
        return this.board.isMoving || this.waiting.length > 0;
    }

    /** Shows the table as it is now, when the player arrives or comes back to it. */
    private restore(): void {
        this.waiting = [];
        this.board.finish();
        this.catchUp();
        this.refresh();
    }

    private catchUp(): void {
        const { state, rules } = this.session;
        this.shown = state;
        this.board.setPlayer(this.session.player);
        this.seatPeople();
        this.board.show(state, rules);
    }

    private seatPeople(): void {
        const { board, session } = this;
        const { view, seatId } = session;
        board.company?.seat(
            (view?.seats ?? [])
                .filter(({ status }) => status !== "empty")
                .map((seat) => {
                    const player = view!.players.indexOf(seat.seatId);
                    return {
                        seatId: seat.seatId,
                        seatIndex: seat.seatIndex,
                        player: player === -1 ? null : player,
                        isMe: seat.seatId === seatId,
                        level: seat.hasStandIn ? STAND_IN_LEVEL : seat.computer,
                    };
                }),
        );
    }

    private takeMove(move: ShownMove<State, Move>): void {
        if (!this.board.company?.confirm(move)) {
            this.waiting.push(move);
            return;
        }
        this.shown = move.after;
        if (prefersReducedMotion()) {
            this.board.finish();
        }
    }

    private beRefused(message: string): void {
        if (this.board.company !== undefined) {
            // The board may be showing a shot that did not count.
            this.restore();
        }
        this.tell(message);
    }

    /** Shows the others what the player does, often enough to follow and no more than the table allows. */
    private sendPose(seconds: number): void {
        const { company } = this.board;
        if (company === undefined || this.session.connection !== "connected" || this.session.ownSeat === null) {
            this.shownPose = null;
            return;
        }
        const last = this.shownPose;
        if (last !== null) {
            last.seconds += seconds;
            if (last.seconds * 1000 < POSE_MS) {
                return;
            }
        }
        const { pose } = company;
        const isSame = last?.pose.length === pose.length && pose.every((number, index) => number === last.pose[index]);
        if (!isSame || last === null || last.seconds >= SAME_POSE_SECONDS) {
            this.shownPose = { pose, seconds: 0 };
            this.session.sendPose(pose);
        }
    }

    private takesKey(press: KeyPress): boolean {
        const isTaken = this.board.company?.takesKey(press) === true;
        if (isTaken) {
            this.refresh();
        }
        return isTaken;
    }

    private follow(): void {
        this.seatPeople();
        if (!this.board.isMoving) {
            this.showNext();
        }
        this.refresh();
    }

    /** Starts the next move that waits, or stands the board as the match is. */
    private showNext(): void {
        const next = this.waiting.shift();
        if (next === undefined) {
            this.catchUp();
            return;
        }
        this.board.setOpen(false);
        this.shown = next.after;
        this.board.play(next, this.session.rules);
        if (prefersReducedMotion()) {
            this.board.finish();
            // Nothing moves that could end later, so what follows the move is shown now.
            this.showNext();
        }
    }

    private update(seconds: number): void {
        this.ui.hold(seconds);
        const wasMoving = this.board.isMoving;
        this.board.update(seconds, this.ui.cover);
        this.sendPose(seconds);
        if (wasMoving && !this.board.isMoving) {
            this.follow();
        }
        if (this.notice !== null) {
            this.notice.seconds -= seconds;
            if (this.notice.seconds <= 0) {
                this.notice = null;
                this.refresh();
            }
        }
        this.clockSeconds += seconds;
        if (this.clockSeconds >= CLOCK_SECONDS) {
            this.clockSeconds = 0;
            this.askAboutAbsence();
            this.refresh();
        }
    }

    private tell(text: string): void {
        this.notice = { text, seconds: NOTICE_SECONDS };
        this.refresh();
    }

    private makeMove(move: Move): void {
        this.notice = null;
        if (!this.session.move(move) && this.board.company !== undefined) {
            this.restore();
        }
        this.refresh();
    }

    private run(command: MatchCommand): void {
        switch (command.action) {
            case "main":
                this.goOn();
                break;
            case "players":
                this.openPlayers();
                break;
            case "rules":
                this.openRules();
                break;
            case "leave":
                this.leaveTable(this.seat.onStandUp);
                break;
            case "openMap":
                this.seat.openMap((go) => this.leaveTable(go));
                break;
            default:
                if (this.canUseBoard || this.board.company !== undefined) {
                    this.board.run(command);
                    this.refresh();
                }
        }
    }

    private get canUseBoard(): boolean {
        return this.session.canMove && !this.isBehind;
    }

    /** What the big button does now. */
    private goOn(): void {
        if (this.isBehind) {
            this.board.finish();
            this.follow();
        } else if (this.canUseBoard) {
            this.board.run({ action: "act" });
            this.refresh();
        } else if (this.session.view?.phase !== "Playing") {
            this.session.pressReady();
        }
    }

    private leaveTable(go: () => void): void {
        const { session } = this;
        const leave = (): void => {
            session.leave();
            go();
        };
        if (this.isSolo || session.view?.phase !== "Playing" || session.player === null) {
            leave();
            return;
        }
        this.seat.closeMap();
        ConfirmDialog.show(
            this.hud.root,
            {
                title: "Leave the match?",
                message:
                    session.view.players.length > 2
                        ? "The computer plays on in your place."
                        : "You lose the match if you leave now.",
                confirmLabel: "Leave Match",
                isDestructive: true,
            },
            leave,
        );
    }

    private openDialog(open: (onClose: () => void) => ModalDialog): void {
        this.dialog?.close();
        this.dialog = open(() => (this.dialog = null));
    }

    private openRules(): void {
        const { game, session, isSolo } = this;
        const isPlaying = session.view?.phase === "Playing";
        this.openDialog((onClose) =>
            openChangeableRules(
                STATION_KINDS[game.kind].name,
                (rules) => game.describeRules(rules),
                {
                    list: game.engine.ruleList,
                    rules: session.rules,
                    canChange: session.isHost,
                    whyNot: !isPlaying
                        ? "The first player at the table chooses the rules."
                        : isSolo
                          ? "To change the rules, choose Start Over under Players first."
                          : "The rules can change once this match is over.",
                    onChange: (rules) => session.changeRules(rules),
                },
                onClose,
            ),
        );
    }

    private openPlayers(): void {
        const { session, isSolo, game } = this;
        const { view: table } = session;
        if (table === null) {
            return;
        }
        this.openDialog((onClose) =>
            openPlayers({
                table,
                ownSeatId: session.seatId,
                isSolo,
                canChange: session.isHost,
                fewestPlayers: game.engine.fewestPlayers,
                onSeatComputer: (seatIndex: number, level: MatchLevel | null) => session.seatComputer(seatIndex, level),
                onStartOver: isSolo && table.phase === "Playing" ? () => session.stopMatch() : null,
                onClose,
            }),
        );
    }

    /** Asks what to do about a player who has been away too long, once for each time that runs out. */
    private askAboutAbsence(): void {
        const { session } = this;
        const seat = session.seatToDecideOn;
        const absence = seat && `${seat.seatId} ${seat.waitUntilMs}`;
        if (seat === null || absence === this.askedAbout || this.dialog !== null || ConfirmDialog.isOpen()) {
            return;
        }
        this.askedAbout = absence;
        const name = nameOfSeat(seat, session.view?.seats ?? [], session.seatId);
        this.openDialog((onClose) =>
            openAbsence(name, (choice) => {
                onClose();
                // They may have come back while the question was open.
                if (session.seatToDecideOn?.seatId === seat.seatId) {
                    session.choose(seat.seatId, choice);
                }
            }),
        );
    }

    private get names(): readonly PlayerName[] {
        const { view, seatId } = this.session;
        return (view?.players ?? []).map((id) => {
            const seat = this.session.seatOf(id);
            return { name: seat && view ? nameOfSeat(seat, view.seats, seatId) : "Gone", isMe: id === seatId };
        });
    }

    private get playerLines(): readonly PlayerLine[] {
        const { shown, game, session } = this;
        const { view, seatId, rules } = session;
        if (view === null) {
            return [];
        }
        if (shown === null || view.players.length === 0) {
            const taken = view.seats.filter(({ status }) => status !== "empty");
            return taken.map((seat) => ({
                name: nameOfSeat(seat, view.seats, seatId),
                score:
                    seat.isReady || seat.computer !== null
                        ? "Ready"
                        : seat.status === "disconnected"
                          ? "Away"
                          : "Not ready",
                isOnTurn: false,
            }));
        }
        const turn = view.phase === "Playing" ? game.engine.turnOf(shown) : null;
        return this.names.map(({ name }, player) => {
            const isAway = session.seatOf(view.players[player])?.status === "disconnected";
            return {
                name,
                score: isAway ? "Away" : game.scoreOf(shown, player, rules),
                isOnTurn: player === turn,
            };
        });
    }

    private get mainButton(): { label: string; canPress: boolean } {
        const { session, board, isSolo } = this;
        if (this.isBehind) {
            return { label: "Hurry", canPress: true };
        }
        const { view } = session;
        if (view?.phase === "Playing") {
            const { act, canAct } = board.controls;
            return { label: act, canPress: this.canUseBoard && canAct };
        }
        const isReady = session.ownSeat?.isReady === true;
        const label = isSolo ? (view?.result ? "Play Again" : "Play") : "Ready";
        return { label, canPress: session.ownSeat !== null && !isReady && session.connection !== "reconnecting" };
    }

    private refresh(): void {
        const { session, board, game, shown, canUseBoard } = this;
        board.setOpen(canUseBoard);
        const { message, news } = matchMessage({
            table: session.view,
            ownSeatId: session.seatId,
            isSolo: this.isSolo,
            nowMs: session.nowMs,
            isMoving: this.isBehind,
            lastMove: shown && game.describeMove(shown, this.names, session.rules),
            task: board.task,
            notice: this.notice?.text ?? null,
            fewestPlayers: game.engine.fewestPlayers,
        });
        this.ui.show({
            players: this.playerLines,
            message,
            news,
            main: this.mainButton,
            controls: canUseBoard || board.company !== undefined ? board.controls : null,
            hasPowerBar: board.controls.power !== null,
            connection: session.connection,
        });
    }

    public getCamera(): UniversalCamera {
        return this.board.camera;
    }

    /** The Rules button has them all. */
    public getHouseRules(): null {
        return null;
    }

    public setCurrencySign(): void {
        // Matches are played for nothing.
    }

    public applyGraphicsQualitySetting(): void {
        // Nothing on these tables comes in more than one quality.
    }

    public resetSoloFunds(): void {
        // Matches are played for nothing.
    }

    public dispose(): void {
        this.dialog?.close();
        this.session.dispose();
        this.ui.dispose();
        this.kit.dispose();
    }
}
