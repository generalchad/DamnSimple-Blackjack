import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { VIEW_DISTANCE } from "../casino/floor/FloorView";
import { STATION_KINDS } from "../casino/floor/StationKinds";
import type { QualityLevel } from "../Constants";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import { centsToChips, chipsToCents } from "../core/Money";
import type { GamePlace } from "../games/GameFiles";
import { addChip, canBet, removeChip } from "../games/baccarat/BetSlip";
import { SoloBaccaratSession, SoloRound } from "../games/baccarat/SoloBaccaratSession";
import {
    BaccaratBet,
    BaccaratBets,
    BetResult,
    isBetId,
    totalChips,
    totalPayoutCents,
} from "../games/baccarat/rules/BaccaratBets";
import { totalOf, winnerOf } from "../games/baccarat/rules/Coup";
import { announce } from "../ui/Announcer";
import type { BaccaratPhase, CoupOutcome } from "../ui/BaccaratMessages";
import { BaccaratUI } from "../ui/BaccaratUI";
import { BET_CHIPS } from "../ui/BetChips";
import { gameRules } from "../ui/GameRules";
import { openGameRules } from "../ui/GameRulesDialog";
import type { BaccaratShortcut } from "../ui/Shortcuts";
import type { TableMessage } from "../ui/StatusStrip";
import { browserRandomInt } from "../utils/browserRandomInt";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import { FLOOR_LAYER } from "./SceneLayers";
import type { FloorSeat, StationScene } from "./StationScene";
import { BACCARAT_ZONES, EYE_HEIGHT, frameTable } from "./baccarat/BaccaratLayout";
import { BaccaratTable } from "./baccarat/BaccaratTable";
import { zoneBeside, ZoneChips } from "./components/FeltZoneLayout";
import { FloorKit, toScene } from "./floor/FloorKit";

const NEAREST_VIEW = 0.05;
/** How much faster the cards come out once the player asks for it. */
const HURRY = 6;
/** The longest moment to show in one frame, so that a slow one does not skip a card. */
const MAX_STEP_SECONDS = 0.1;
/** A press this soon after the result was meant to hurry the cards, and must not bet or clear the table. */
const LATE_PRESS_MS = 500;
const NO_BETS: BaccaratBets = {};

/** A Baccarat table on the casino floor, seen from straight above. */
export class BaccaratScene implements StationScene {
    private readonly kit: FloorKit;
    private readonly session: SoloBaccaratSession;
    private readonly table: BaccaratTable;
    private readonly camera: UniversalCamera;
    private readonly ui: BaccaratUI;
    private readonly seat: FloorSeat;
    private phase: BaccaratPhase = "betting";
    private bets = NO_BETS;
    private chip = BET_CHIPS[0].value;
    private spot: BaccaratBet = "player";
    /** How far the cards have come out. The coup itself is settled and saved before the first one moves. */
    private dealing = { seconds: 0, pace: 1 };
    private landedAt = Number.NEGATIVE_INFINITY;
    private rules: { close(): void } | null = null;
    private shownMessage: TableMessage | null = null;

    constructor({ scene, hud, onOpenSettings, options: { floorSeat } }: GamePlace) {
        if (floorSeat === undefined) {
            throw new Error("A Baccarat table stands only on the casino floor.");
        }
        this.seat = floorSeat;
        this.session = new SoloBaccaratSession(new CasinoWalletStorage(), browserRandomInt);
        this.kit = new FloorKit(scene);
        const { x, z, rotationY } = floorSeat.placement;
        this.kit.moveTo({ x, y: 0, z, rotationY });
        this.table = new BaccaratTable(this.kit, () => this.session.cardsLeft, {
            onAdd: (zoneId) => this.runAt(zoneId, "add"),
            onRemove: (zoneId) => this.runAt(zoneId, "remove"),
            onPoint: (zoneId) => this.chooseSpot(zoneId),
        });
        this.camera = this.createCamera(scene);
        this.ui = new BaccaratUI(hud, (command) => this.run(command), onOpenSettings);

        const frames = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, MAX_STEP_SECONDS));
        });
        const presses = scene.onPointerObservable.add(() => this.hurry(), PointerEventTypes.POINTERDOWN);
        this.kit.own({
            dispose: () => {
                scene.onBeforeRenderObservable.remove(frames);
                scene.onPointerObservable.remove(presses);
            },
        });
        this.showLastRound();
        this.frame();
        this.refresh();
    }

    /** Puts the finished coup from the save back on the table, for a player who reloaded or walked away. */
    private showLastRound(): void {
        const { lastRound } = this.session;
        if (lastRound !== null) {
            this.phase = "result";
            this.bets = lastRound.bets;
            this.table.cards.start(lastRound.coup);
            this.table.cards.showAt(this.table.cards.duration);
        }
    }

    private createCamera(scene: Scene): UniversalCamera {
        const camera = this.kit.own(new UniversalCamera("baccaratCamera", new Vector3(0, EYE_HEIGHT, 0), scene));
        camera.parent = this.table.felt;
        // Only once, straight down. Moving the camera afterwards keeps the way it faces.
        camera.setTarget(Vector3.Zero());
        camera.minZ = toScene(NEAREST_VIEW);
        camera.maxZ = toScene(VIEW_DISTANCE);
        camera.layerMask |= FLOOR_LAYER;
        return camera;
    }

    /** Keeps the whole felt in view above the buttons, whatever the size of either. */
    private frame(): void {
        const engine = this.kit.scene.getEngine();
        const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        const { fieldOfView, z } = frameTable(aspect, this.ui.coveredShare);
        this.camera.fov = fieldOfView;
        this.camera.position.z = z;
    }

    private update(seconds: number): void {
        this.frame();
        if (this.phase !== "dealing") {
            return;
        }
        this.dealing.seconds += seconds * this.dealing.pace;
        if (this.dealing.seconds >= this.table.cards.duration) {
            this.land();
            return;
        }
        this.table.cards.showAt(this.dealing.seconds);
        this.table.showTotals(this.session.lastRound?.coup ?? null);
    }

    private run(command: BaccaratShortcut): void {
        switch (command.action) {
            case "pickChip":
                this.chip = BET_CHIPS[command.chip].value;
                this.refresh();
                break;
            case "move": {
                const from = BACCARAT_ZONES.find(({ id }) => id === this.spot)!;
                this.chooseSpot(zoneBeside(BACCARAT_ZONES, from, command.right, command.up).id);
                break;
            }
            case "add":
            case "remove":
                this.changeBet(command.action);
                break;
            case "clear":
                this.startBetting();
                break;
            case "deal":
                this.dealOrHurry();
                break;
            case "rules":
                this.rules = openGameRules(
                    STATION_KINDS.baccarat.name,
                    gameRules("baccarat") ?? [],
                    () => (this.rules = null),
                );
                break;
            case "leave":
                this.seat.onStandUp();
                break;
            case "openMap":
                // Bets on the felt are not taken until the deal, and a coup that is still coming out is already paid.
                this.seat.openMap((go) => go());
                break;
        }
    }

    private runAt(zoneId: string, action: "add" | "remove"): void {
        this.chooseSpot(zoneId);
        this.changeBet(action);
    }

    private chooseSpot(zoneId: string): void {
        if (isBetId(zoneId) && zoneId !== this.spot) {
            this.spot = zoneId;
            this.refresh();
        }
    }

    private changeBet(action: "add" | "remove"): void {
        if (this.phase === "result") {
            // The first press only clears the table, so that nobody bets without seeing where.
            this.startBetting();
            return;
        }
        if (this.phase === "dealing") {
            return;
        }
        const next =
            action === "add"
                ? addChip(this.bets, this.spot, this.chip, this.session.bettingFunds)
                : removeChip(this.bets, this.spot, this.chip);
        if (next === null) {
            announce("You do not have enough chips left for that bet.");
            return;
        }
        this.bets = next;
        this.refresh();
    }

    private get isLatePress(): boolean {
        return performance.now() - this.landedAt < LATE_PRESS_MS;
    }

    private startBetting(): void {
        if (this.phase === "dealing" || this.isLatePress) {
            return;
        }
        this.phase = "betting";
        this.bets = NO_BETS;
        this.table.cards.clear();
        this.refresh();
    }

    private hurry(): void {
        if (this.phase === "dealing") {
            this.dealing.pace = HURRY;
        }
    }

    private dealOrHurry(): void {
        if (this.phase === "dealing") {
            this.hurry();
            return;
        }
        if (this.isLatePress) {
            return;
        }
        const round = this.session.deal(this.bets);
        if (round === null) {
            return;
        }
        this.phase = "dealing";
        this.dealing = { seconds: 0, pace: 1 };
        this.table.cards.start(round.coup);
        this.refresh();
        if (prefersReducedMotion()) {
            this.land();
        }
    }

    /** Shows how the coup went, now that every card can be read. */
    private land(): void {
        this.phase = "result";
        this.landedAt = performance.now();
        this.table.cards.showAt(this.table.cards.duration);
        this.refresh();
    }

    /** Shows the table and its player's funds as they are now, with nothing given away while the cards come out. */
    private refresh(): void {
        const { session, table, phase, bets, spot } = this;
        const round = phase === "betting" ? null : session.lastRound;
        const results = round?.results ?? {};
        const isDealing = phase === "dealing";
        const funds = session.bettingFunds;

        table.showWinners(isDealing ? session.winners.slice(0, -1) : session.winners);
        table.showTotals(round?.coup ?? null);
        table.bets.setOpen(!isDealing);
        table.bets.choose(spot);
        table.bets.show(chipsOnFelt(bets, phase === "result" ? results : null));
        this.ui.show({
            phase,
            shownCents: session.balanceCents - (isDealing ? totalPayoutCents(results) : 0),
            bets,
            chip: this.chip,
            spot,
            outcome: phase === "result" && round !== null ? outcomeOf(round) : null,
            canAdd: addChip(bets, spot, this.chip, funds) !== null,
            canDeal: !isDealing && canBet(bets, funds),
            isOutOfFunds: !isDealing && session.isOutOfFunds,
        });
        this.showMessage();
    }

    private showMessage(): void {
        const { message } = this.ui;
        if (message !== null && message.text !== this.shownMessage?.text) {
            this.shownMessage = message;
            this.table.showMessage(message.text, message.tone === "win");
        }
    }

    public getCamera(): UniversalCamera {
        return this.camera;
    }

    /** The Rules button beside Deal has them all. */
    public getHouseRules(): null {
        return null;
    }

    public setCurrencySign(sign: string): void {
        this.ui.setCurrencySign(sign);
        this.showMessage();
    }

    public applyGraphicsQualitySetting(level: QualityLevel): void {
        this.table.cards.setQualityLevel(level);
    }

    public resetSoloFunds(): void {
        if (this.phase === "dealing") {
            this.land();
        }
        this.session.resetFunds();
        this.refresh();
    }

    public dispose(): void {
        this.rules?.close();
        this.ui.dispose();
        this.kit.dispose();
    }
}

/** @param results What each bet came to, or null until the player may know. Lost chips are gone from the felt. */
function chipsOnFelt(
    bets: BaccaratBets,
    results: Partial<Record<BaccaratBet, BetResult>> | null,
): Record<string, ZoneChips> {
    return Object.fromEntries(
        Object.entries(bets).map(([spot, stake]) => {
            const result = results?.[spot as BaccaratBet];
            if (result === undefined) {
                return [spot, { stake, winnings: 0 }];
            }
            const { stakeCents, payoutCents } = result;
            return payoutCents === 0
                ? [spot, { stake: 0, winnings: 0 }]
                : [spot, { stake, winnings: centsToChips(payoutCents - stakeCents) }];
        }),
    );
}

function outcomeOf({ coup, bets, results }: SoloRound): CoupOutcome {
    return {
        winner: winnerOf(coup),
        playerTotal: totalOf(coup.player),
        bankerTotal: totalOf(coup.banker),
        netCents: totalPayoutCents(results) - chipsToCents(totalChips(bets)),
    };
}
