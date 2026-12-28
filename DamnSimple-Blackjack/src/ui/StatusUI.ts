import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { BaseUI } from "./BaseUI";
import { ConnectionNotice } from "./ConnectionNotice";
import { formatChips } from "../core/Money";
import { outOfFundsAdvice } from "../game/BlackjackStation";
import { OnlineHudState, TableSession } from "../game/TableSession";
import { GameState, GameResult } from "../game/GameState";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { TableStatusPresentation, TableStatusTone } from "../scenes/components/TableStatusModel";
import {
    createCaption,
    createFundsPanel,
    createReadout,
    createReadoutValue,
    NO_VALUE,
    showAmount,
} from "./factories/Readouts";
import { OnlineReadouts } from "./OnlineReadouts";
import type { TableMessage } from "./StatusStrip";
import { TableAnnouncer } from "./Announcer";
import { Theme } from "./Theme";

const SCORE_PILL_WIDTH = "170px";
const PLAYER_CAPTION = "PLAYER";

export class StatusUI extends BaseUI {
    private session: TableSession;
    private playerScore?: ReturnType<typeof createScorePill>;
    private onlineReadouts?: OnlineReadouts;
    private dealerScoreText!: TextBlock;
    private lastStatusText = "";
    private lastStatusTone: TableStatusTone | null = null;
    private lastTransitionKey = "";
    private fundsText!: TextBlock;
    private betText!: TextBlock;
    private insuranceBetText!: TextBlock;
    private currencySign: string = "$";
    private readonly connectionNotice: ConnectionNotice | null;
    private pendingBet = 0;
    private tableMessage: TableMessage | null = null;
    private readonly announcer = new TableAnnouncer();
    private readonly onStatusChanged: ((status: TableStatusPresentation) => void) | undefined;

    constructor(
        guiRoot: AdvancedDynamicTexture,
        session: TableSession,
        onReturnToSolo?: () => void,
        onStatusChanged?: (status: TableStatusPresentation) => void,
    ) {
        super(guiRoot, "StatusUI");
        this.session = session;
        this.onStatusChanged = onStatusChanged;
        this.createControls();
        this.connectionNotice = session.mode === "online" ? new ConnectionNotice(this.layer, onReturnToSolo) : null;
        // `GameUI` updates this once every panel is there. Any sooner, a screen reader would hear about a bet of $0,
        // and then only that it changed.
    }

    private createControls(): void {
        if (this.session.mode === "online") {
            this.onlineReadouts = new OnlineReadouts(this.layer);
        } else {
            this.playerScore = createScorePill("playerScore", PLAYER_CAPTION);
            const { pill } = this.playerScore;
            pill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            pill.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
            pill.left = "20px";
            pill.top = "-20px";
            this.layer.addControl(pill);
        }

        const dealerScore = createScorePill("dealerScore", "DEALER");
        this.dealerScoreText = dealerScore.value;
        dealerScore.pill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        dealerScore.pill.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        dealerScore.pill.left = "20px";
        if (this.session.mode === "online") {
            dealerScore.pill.width = "110px";
        }
        dealerScore.pill.top = "15px";
        this.layer.addControl(dealerScore.pill);

        this.createFundsPanel();
    }

    private emitStatus(status: string, tone: TableStatusTone, transitionKey: string): void {
        if (
            status === this.lastStatusText &&
            tone === this.lastStatusTone &&
            transitionKey === this.lastTransitionKey
        ) {
            return;
        }
        this.lastStatusText = status;
        this.lastStatusTone = tone;
        this.lastTransitionKey = transitionKey;
        this.onStatusChanged?.({ text: status, tone, transitionKey });
    }

    private createFundsPanel(): void {
        const { stack, funds, second } = createFundsPanel(this.guiRoot, this.layer, "bet", "BET");
        this.fundsText = funds;
        this.betText = second;

        this.insuranceBetText = new TextBlock("insuranceBetText", "");
        this.insuranceBetText.color = Theme.color.mustard;
        this.insuranceBetText.fontFamily = Theme.fontFamily;
        this.insuranceBetText.fontSize = 13;
        this.insuranceBetText.height = "20px";
        this.insuranceBetText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.insuranceBetText.isVisible = false;
        stack.addControl(this.insuranceBetText);
    }

    public setCurrencySign(sign: string): void {
        this.currencySign = sign;
        this.update();
    }

    /** Takes the bet being built on the betting panel, so it can be read out. */
    public setPendingBet(bet: number): void {
        if (bet !== this.pendingBet) {
            this.pendingBet = bet;
            this.update();
        }
    }

    /** What the online table is saying: a connection notice, or else its status. Null in Solo mode. */
    public getTableMessage(): TableMessage | null {
        return this.tableMessage;
    }

    public update(): void {
        const gameState = this.session.getGameState();
        const playerHands = this.session.getPlayerHands();
        const activeHandInfo = this.session.getActivePlayerHandInfo();
        const dealerHand = this.session.getDealerHand();
        const playerScore = activeHandInfo ? HandEvaluator.calculateScore(activeHandInfo.cards).score : 0;

        const hasPlayerCards = gameState !== GameState.Initial && !!activeHandInfo && activeHandInfo.cards.length > 0;
        const scoreText = hasPlayerCards && playerScore > 0 ? `${playerScore}` : NO_VALUE;

        const showsHandNumber =
            playerHands.length > 1 &&
            (gameState === GameState.PlayerTurn ||
                gameState === GameState.DealerTurn ||
                gameState === GameState.GameOver);
        const caption = showsHandNumber
            ? `HAND ${this.session.getActivePlayerHandIndex() + 1} OF ${playerHands.length}`
            : PLAYER_CAPTION;

        if (this.playerScore) {
            this.playerScore.value.text = scoreText;
            this.playerScore.caption.text = caption;
        }
        this.onlineReadouts?.updateHand(playerHands, this.session.getActivePlayerHandIndex(), caption, scoreText);

        let dealerScoreDisplay = "?";
        const dealerVisibleScore = this.session.getDealerScore();
        const dealerFullScore = this.session.getDealerFullScore();

        if (gameState === GameState.Initial || dealerHand.length === 0) {
            dealerScoreDisplay = NO_VALUE;
        } else if (
            gameState === GameState.PlayerTurn ||
            gameState === GameState.Betting ||
            gameState === GameState.Dealing
        ) {
            dealerScoreDisplay = dealerVisibleScore > 0 ? `${dealerVisibleScore}` : "?";
        } else if (gameState === GameState.DealerTurn || gameState === GameState.GameOver) {
            dealerScoreDisplay = `${dealerFullScore}`;
        }
        this.dealerScoreText.text = dealerScoreDisplay;

        showAmount(this.fundsText, this.session.getPlayerFunds(), this.currencySign);

        let currentBetDisplay = this.session.getCurrentBet();
        if (this.session.mode === "solo") {
            if (gameState === GameState.GameOver && playerHands.length > 1) {
                currentBetDisplay = playerHands.reduce((sum, hand) => sum + hand.bet, 0);
            } else if (activeHandInfo) {
                currentBetDisplay = activeHandInfo.bet;
            }
        }
        if (currentBetDisplay > 0) {
            showAmount(this.betText, currentBetDisplay, this.currencySign);
        } else {
            this.betText.text = NO_VALUE;
        }
        this.betText.isVisible = gameState !== GameState.Initial && gameState !== GameState.Betting;

        const insuranceBet = this.session.getInsuranceBetAmount();
        const insuranceResultMessage = this.session.getInsuranceResultMessage();
        if (
            insuranceBet > 0 &&
            (gameState === GameState.PlayerTurn ||
                gameState === GameState.DealerTurn ||
                gameState === GameState.GameOver ||
                gameState === GameState.Dealing)
        ) {
            this.insuranceBetText.text = `Insurance: ${formatChips(insuranceBet, this.currencySign)}`;
            this.insuranceBetText.isVisible = true;
        } else if (insuranceResultMessage && (gameState === GameState.DealerTurn || gameState === GameState.GameOver)) {
            this.insuranceBetText.text = insuranceResultMessage;
            this.insuranceBetText.isVisible = true;
        } else {
            this.insuranceBetText.isVisible = false;
        }

        let status = "";
        let tone: TableStatusTone = "neutral";
        switch (gameState) {
            // The Sit Down button and the bet panel take the sign's place and say it themselves.
            case GameState.Initial:
            case GameState.Betting:
                status = "";
                tone = "neutral";
                break;
            case GameState.Dealing:
                status = "Dealing Cards...";
                tone = "neutral";
                break;
            case GameState.PlayerTurn:
                status = "Your Turn";
                tone = "turn";
                if (activeHandInfo) {
                    if (playerScore > 21) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} Bust!`;
                        tone = "bust";
                    } else if (activeHandInfo.isBlackjack) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} Blackjack!`;
                        tone = "blackjack";
                    } else if (playerScore === 21) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} is 21!`;
                        tone = "turn";
                    }
                    if (this.session.isInsuranceOfferOpen()) {
                        status = "Insurance Available";
                        tone = "insurance";
                    }
                }
                break;
            case GameState.DealerTurn:
                status = "Dealer's Turn";
                tone = "neutral";
                break;
            case GameState.GameOver:
                if (playerHands.length > 0) {
                    let anyPlayerWinsOrBlackjack = false;
                    let anyPush = false;
                    let hasBlackjack = false;

                    playerHands.forEach((hand) => {
                        if (hand.result === GameResult.PlayerWins) anyPlayerWinsOrBlackjack = true;
                        if (hand.result === GameResult.PlayerBlackjack) {
                            anyPlayerWinsOrBlackjack = true;
                            hasBlackjack = true;
                        }
                        if (hand.result === GameResult.Push) anyPush = true;
                    });

                    const allHandsEffectivelyBusted = playerHands.every(
                        (h) => HandEvaluator.calculateScore(h.cards).score > 21 && h.result === GameResult.DealerWins,
                    );

                    if (allHandsEffectivelyBusted) {
                        status = playerHands.length > 1 ? "Bust - All Hands!" : "Bust!";
                        tone = "bust";
                    } else if (hasBlackjack) {
                        status = "Blackjack!";
                        tone = "blackjack";
                    } else if (anyPlayerWinsOrBlackjack) {
                        status = "You Win!";
                        tone = "win";
                    } else if (
                        anyPush &&
                        playerHands.every((h) => h.result === GameResult.Push || h.result === GameResult.DealerWins)
                    ) {
                        status = "Push!";
                        tone = "neutral";
                    } else {
                        status = "Dealer Wins";
                        tone = "loss";
                    }
                } else {
                    status = "Round Over";
                    tone = "neutral";
                }
                break;
            default:
                status = "";
                tone = "neutral";
                break;
        }

        let transitionKey = status === "" ? "" : `${tone}:${status}`;
        let statusWithoutCountdown = status;
        let notice: string | null = null;
        const onlineView = this.session.mode === "online" ? this.session.getOnlineTableView() : null;
        if (onlineView !== null) {
            const resolved = this.resolveOnlineStatus(onlineView, status, tone);
            status = resolved.status;
            tone = resolved.tone;
            transitionKey = resolved.transitionKey;
            statusWithoutCountdown = resolved.statusWithoutCountdown;
        }
        this.emitStatus(status, tone, transitionKey);
        if (onlineView !== null) {
            notice = this.connectionNotice?.show(onlineView.connectionStatus, onlineView.lastErrorMessage) ?? null;
            this.tableMessage = notice === null ? { text: status, tone } : { text: notice, tone: "neutral" };
            // The connection notice takes the strip's place.
            this.onlineReadouts?.updateStatus(notice === null ? this.tableMessage : null);
        }
        this.announcer.update({
            gameState,
            status: statusWithoutCountdown,
            tone,
            handScores: playerHands.map((hand) => HandEvaluator.calculateScore(hand.cards).score),
            activeHandIndex: this.session.getActivePlayerHandIndex(),
            dealerScore: gameState === GameState.GameOver ? dealerFullScore : dealerVisibleScore,
            bet: gameState === GameState.Betting ? this.pendingBet : currentBetDisplay,
            funds: this.session.getPlayerFunds(),
            currencySign: this.currencySign,
            outOfFundsAdvice: outOfFundsAdvice(this.session),
            insuranceResult: insuranceResultMessage,
            notice,
        });
    }

    private resolveOnlineStatus(
        view: OnlineHudState,
        baseStatus: string,
        baseTone: TableStatusTone,
    ): { status: string; statusWithoutCountdown: string; tone: TableStatusTone; transitionKey: string } {
        const phase = view.phase;
        const localIndex = view.localSeatIndex;
        const actingIndex = view.actingSeatIndex;
        const anotherSeatActing = actingIndex !== null && actingIndex !== localIndex;
        const actingLabel = view.actingSeatLabel ?? (actingIndex !== null ? `Seat ${actingIndex + 1}` : "");
        let status = baseStatus;
        let tone: TableStatusTone = baseTone;

        if (view.watchingUntilNextRound) {
            status = "Watching until next round";
            tone = "neutral";
        } else if (phase === "Betting") {
            status = !view.canBet && !view.canPass ? "Bet placed — waiting for table..." : "Betting";
            tone = "neutral";
        } else if (phase === "Insurance") {
            if (this.session.isInsuranceOfferOpen()) {
                status = "Insurance Available";
                tone = "insurance";
            } else if (anotherSeatActing) {
                status = `Waiting for ${actingLabel}...`;
                tone = "neutral";
            } else {
                status = "Insurance";
                tone = "neutral";
            }
        } else if (phase === "PlayerTurns") {
            if (anotherSeatActing) {
                status = `Waiting for ${actingLabel}...`;
                tone = "neutral";
            }
        } else if (phase === "Dealing") {
            if (status.length === 0) {
                status = "Dealing Cards...";
            }
            tone = "neutral";
        } else if (phase === "DealerTurn") {
            if (status.length === 0) {
                status = "Dealer's Turn";
            }
            tone = "neutral";
        } else if (anotherSeatActing) {
            status = `Waiting for ${actingLabel}...`;
            tone = "neutral";
        }

        const transitionKey = status === "" ? "" : `${tone}:${status}`;
        const statusWithoutCountdown = status;
        if (
            (phase === "Betting" || phase === "Insurance" || phase === "PlayerTurns") &&
            view.phaseRemainingMs !== null
        ) {
            const seconds = Math.max(0, Math.ceil(view.phaseRemainingMs / 1000));
            status = status.length > 0 ? `${status} · ${seconds}s` : `${seconds}s`;
        }
        return { status, statusWithoutCountdown, tone, transitionKey };
    }
}

/** A score readout in the same caption-over-value form as the funds panel. */
function createScorePill(name: string, caption: string): { pill: Rectangle; caption: TextBlock; value: TextBlock } {
    const pill = new Rectangle(`${name}Pill`);
    pill.width = SCORE_PILL_WIDTH;
    pill.adaptHeightToChildren = true;
    pill.cornerRadius = Theme.radius.control;
    pill.background = Theme.color.surface;
    pill.color = Theme.color.border;
    pill.thickness = 2;
    pill.shadowColor = Theme.color.shadow;
    pill.shadowBlur = 12;
    pill.shadowOffsetY = 4;

    const captionText = createCaption(`${name}Caption`, caption);
    const value = createReadoutValue(name, NO_VALUE);
    const readout = createReadout(`${name}Readout`, captionText, value);
    readout.paddingTop = "6px";
    readout.paddingBottom = "6px";
    pill.addControl(readout);

    return { pill, caption: captionText, value };
}
