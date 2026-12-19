import { Scene } from "@babylonjs/core";
import { Button, Control, Rectangle, StackPanel, TextBlock } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { OnlineHudState, TableSession } from "../game/TableSession";
import { GameState, GameResult } from "../game/GameState";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { createStarburst } from "./factories/GoogieOrnaments";
import { createEqualRow, createSpacer, createThemedButton } from "./factories/ThemedControls";
import { Theme } from "./Theme";
import { UI_FELT_MESSAGE_OFFSET } from "../Constants";

const SCORE_PILL_WIDTH = "170px";
const BANNER_WIDTH = "480px";
const BANNER_HEIGHT = "56px";
const BANNER_ROTATION_RADIANS = (-3 * Math.PI) / 180;
const PLAYER_CAPTION = "PLAYER";
/** Shown where a readout has nothing to count yet. */
const NO_VALUE = "--";
/** Clears the settings button, which shares the top-right corner. */
const FUNDS_PANEL_RIGHT_OFFSET = "-72px";
/** How long an online error message stays visible when no connection banner overrides it. */
const ERROR_DISPLAY_MS = 4000;

export class StatusUI extends BaseUI {
    private session: TableSession;
    private playerScoreText!: TextBlock;
    private playerCaptionText!: TextBlock;
    private dealerScoreText!: TextBlock;
    private gameStatusBanner!: Rectangle;
    private gameStatusText!: TextBlock;
    private fundsText!: TextBlock;
    private betText!: TextBlock;
    private insuranceBetText!: TextBlock;
    private currencySign: string = "$";
    private connectionBanner: Rectangle | null = null;
    private connectionMessageText: TextBlock | null = null;
    private connectionPlaySoloButton: Button | null = null;
    private connectionPlaySoloSpacer: Control | null = null;
    private lastObservedError: string | null = null;
    private lastErrorShownAtMs = 0;
    private isErrorExpired = false;
    private readonly onReturnToSolo: (() => void) | undefined;

    constructor(scene: Scene, session: TableSession, onReturnToSolo?: () => void) {
        super(scene, "StatusUI");
        this.session = session;
        this.onReturnToSolo = onReturnToSolo;
        this.createControls();
        if (session.mode === "online") {
            this.createConnectionBanner();
        }
        this.update();
    }

    private createControls(): void {
        const playerScore = createScorePill("playerScore", PLAYER_CAPTION);
        this.playerScoreText = playerScore.value;
        this.playerCaptionText = playerScore.caption;
        playerScore.pill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        playerScore.pill.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
        playerScore.pill.left = "20px";
        playerScore.pill.top = "-20px";
        this.guiTexture.addControl(playerScore.pill);

        const dealerScore = createScorePill("dealerScore", "DEALER");
        this.dealerScoreText = dealerScore.value;
        dealerScore.pill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        dealerScore.pill.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        dealerScore.pill.left = "20px";
        dealerScore.pill.top = "15px";
        this.guiTexture.addControl(dealerScore.pill);

        this.createStatusBanner();
        this.createFundsPanel();
    }

    private createStatusBanner(): void {
        const banner = new Rectangle("gameStatusBanner");
        banner.width = BANNER_WIDTH;
        banner.height = BANNER_HEIGHT;
        banner.cornerRadius = Theme.radius.panel;
        banner.background = Theme.color.surface;
        banner.color = Theme.color.neon;
        banner.thickness = 2;
        banner.shadowColor = Theme.color.glowNeon;
        banner.shadowBlur = 18;
        banner.shadowOffsetX = 0;
        banner.shadowOffsetY = 0;
        banner.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        banner.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        banner.top = UI_FELT_MESSAGE_OFFSET;
        banner.rotation = BANNER_ROTATION_RADIANS;
        this.guiTexture.addControl(banner);
        this.gameStatusBanner = banner;

        const star = createStarburst("gameStatusStarburst", 22, Theme.color.accent);
        star.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        star.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        star.left = "16px";
        banner.addControl(star);

        this.gameStatusText = new TextBlock("gameStatus", "");
        this.gameStatusText.color = Theme.color.text;
        this.gameStatusText.fontFamily = Theme.signFontFamily;
        this.gameStatusText.fontSize = 34;
        this.gameStatusText.height = "44px";
        this.gameStatusText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.gameStatusText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        this.gameStatusText.shadowColor = Theme.color.glowAccent;
        this.gameStatusText.shadowBlur = 14;
        this.gameStatusText.shadowOffsetX = 0;
        this.gameStatusText.shadowOffsetY = 0;
        banner.addControl(this.gameStatusText);
    }

    private createConnectionBanner(): void {
        const banner = new Rectangle("onlineConnectionBanner");
        banner.width = "560px";
        banner.adaptHeightToChildren = true;
        banner.cornerRadius = Theme.radius.control;
        banner.background = Theme.color.surface;
        banner.color = Theme.color.border;
        banner.thickness = 2;
        banner.shadowColor = Theme.color.shadow;
        banner.shadowBlur = 14;
        banner.shadowOffsetY = 4;
        banner.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        banner.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        banner.top = "14px";
        banner.isVisible = false;
        this.guiTexture.addControl(banner);

        const stack = new StackPanel("onlineConnectionStack");
        stack.width = "100%";
        stack.paddingTop = "6px";
        stack.paddingBottom = "6px";
        stack.paddingLeft = "12px";
        stack.paddingRight = "12px";
        banner.addControl(stack);

        const message = new TextBlock("onlineConnectionMessage", "");
        message.height = "26px";
        message.fontFamily = Theme.displayFontFamily;
        message.fontSize = 16;
        message.color = Theme.color.text;
        message.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        stack.addControl(message);

        const spacer = createSpacer("6px");
        spacer.isVisible = false;
        stack.addControl(spacer);

        const button = createThemedButton("playSoloButton", "Play Solo", "primary", "140px");
        button.height = "36px";
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        button.isVisible = false;
        button.onPointerUpObservable.add(() => {
            if (this.onReturnToSolo) {
                this.onReturnToSolo();
            }
        });
        stack.addControl(button);

        this.connectionBanner = banner;
        this.connectionMessageText = message;
        this.connectionPlaySoloSpacer = spacer;
        this.connectionPlaySoloButton = button;
    }

    private createFundsPanel(): void {
        const fundsPanel = new Rectangle("fundsPanel");
        fundsPanel.width = "260px";
        fundsPanel.adaptHeightToChildren = true;
        fundsPanel.cornerRadius = Theme.radius.control;
        fundsPanel.background = Theme.color.surface;
        fundsPanel.thickness = 2;
        fundsPanel.color = Theme.color.border;
        fundsPanel.shadowColor = Theme.color.shadow;
        fundsPanel.shadowBlur = 18;
        fundsPanel.shadowOffsetY = 6;
        fundsPanel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        fundsPanel.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        fundsPanel.top = "15px";
        fundsPanel.left = FUNDS_PANEL_RIGHT_OFFSET;
        this.guiTexture.addControl(fundsPanel);

        const fundsStack = new StackPanel("fundsStack");
        fundsStack.paddingTop = "10px";
        fundsStack.paddingBottom = "10px";
        fundsStack.paddingLeft = "14px";
        fundsStack.paddingRight = "14px";
        fundsPanel.addControl(fundsStack);

        this.fundsText = createReadoutValue("fundsText", `${this.currencySign}0`);
        this.betText = createReadoutValue("betText", `${this.currencySign}0`);
        const fundsReadout = createReadout("fundsReadout", createCaption("fundsCaption", "FUNDS"), this.fundsText);
        const betReadout = createReadout("betReadout", createCaption("betCaption", "BET"), this.betText);
        fundsStack.addControl(createEqualRow("fundsBetRow", "56px", 12, [fundsReadout, betReadout]));

        this.insuranceBetText = new TextBlock("insuranceBetText", "");
        this.insuranceBetText.color = Theme.color.mustard;
        this.insuranceBetText.fontFamily = Theme.fontFamily;
        this.insuranceBetText.fontSize = 13;
        this.insuranceBetText.height = "20px";
        this.insuranceBetText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        this.insuranceBetText.isVisible = false;
        fundsStack.addControl(this.insuranceBetText);
    }

    public setCurrencySign(sign: string): void {
        this.currencySign = sign;
        this.update();
    }

    public update(): void {
        const gameState = this.session.getGameState();
        const playerHands = this.session.getPlayerHands();
        const activeHandInfo = this.session.getActivePlayerHandInfo();
        const dealerHand = this.session.getDealerHand();
        const playerScore = activeHandInfo ? HandEvaluator.calculateScore(activeHandInfo.cards).score : 0;

        const hasPlayerCards = gameState !== GameState.Initial && !!activeHandInfo && activeHandInfo.cards.length > 0;
        this.playerScoreText.text = hasPlayerCards && playerScore > 0 ? `${playerScore}` : NO_VALUE;

        const showsHandNumber =
            playerHands.length > 1 &&
            (gameState === GameState.PlayerTurn ||
                gameState === GameState.DealerTurn ||
                gameState === GameState.GameOver);
        this.playerCaptionText.text = showsHandNumber
            ? `HAND ${this.session.getActivePlayerHandIndex() + 1} OF ${playerHands.length}`
            : PLAYER_CAPTION;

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

        this.fundsText.text = `${this.currencySign}${this.session.getPlayerFunds()}`;

        let currentBetDisplay = 0;
        if (gameState === GameState.GameOver && playerHands.length > 1) {
            currentBetDisplay = playerHands.reduce((sum, hand) => sum + hand.bet, 0);
            this.betText.text = currentBetDisplay > 0 ? `${this.currencySign}${currentBetDisplay}` : NO_VALUE;
        } else if (activeHandInfo) {
            currentBetDisplay = activeHandInfo.bet;
            this.betText.text = currentBetDisplay > 0 ? `${this.currencySign}${currentBetDisplay}` : NO_VALUE;
        } else if (gameState === GameState.Betting || gameState === GameState.Initial) {
            this.betText.text =
                this.session.getCurrentBet() > 0 ? `${this.currencySign}${this.session.getCurrentBet()}` : NO_VALUE;
        } else {
            this.betText.text =
                this.session.getCurrentBet() > 0 ? `${this.currencySign}${this.session.getCurrentBet()}` : NO_VALUE;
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
            this.insuranceBetText.text = `Insurance: ${this.currencySign}${insuranceBet}`;
            this.insuranceBetText.isVisible = true;
        } else if (insuranceResultMessage && (gameState === GameState.DealerTurn || gameState === GameState.GameOver)) {
            this.insuranceBetText.text = insuranceResultMessage;
            this.insuranceBetText.isVisible = true;
        } else {
            this.insuranceBetText.isVisible = false;
        }

        let status = "";
        switch (gameState) {
            // The Sit Down button and the bet panel take the sign's place and say it themselves.
            case GameState.Initial:
            case GameState.Betting:
                status = "";
                break;
            case GameState.Dealing:
                status = "Dealing Cards...";
                break;
            case GameState.PlayerTurn:
                status = "Your Turn";
                if (activeHandInfo) {
                    if (playerScore > 21) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} Bust!`;
                    } else if (activeHandInfo.isBlackjack) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} Blackjack!`;
                    } else if (playerScore === 21) {
                        status = `Hand ${this.session.getActivePlayerHandIndex() + 1} is 21!`;
                    }
                    if (this.session.isInsuranceOfferOpen()) {
                        status = "Insurance Available";
                    }
                }
                break;
            case GameState.DealerTurn:
                status = "Dealer's Turn";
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
                        if (playerHands.length > 1) {
                            status = "Bust - All Hands!";
                        } else {
                            status = "Bust!";
                        }
                    } else if (hasBlackjack) {
                        status = "Blackjack!";
                    } else if (anyPlayerWinsOrBlackjack) {
                        status = "You Win!";
                    } else if (
                        anyPush &&
                        playerHands.every((h) => h.result === GameResult.Push || h.result === GameResult.DealerWins)
                    ) {
                        status = "Push!";
                    } else {
                        status = "Dealer Wins";
                    }
                } else {
                    status = "Round Over";
                }
                break;
            default:
                status = "";
                break;
        }

        const onlineView = this.session.mode === "online" ? this.session.getOnlineTableView() : null;
        if (onlineView !== null) {
            status = this.resolveOnlineStatus(onlineView, status);
            this.gameStatusText.fontSize = status.length > 28 ? 20 : status.length > 18 ? 26 : 30;
            this.updateConnectionBanner(onlineView);
        } else {
            this.gameStatusText.fontSize = 34;
        }
        this.gameStatusText.text = status;
        this.gameStatusBanner.isVisible = status !== "";
    }

    private resolveOnlineStatus(view: OnlineHudState, baseStatus: string): string {
        const phase = view.phase;
        const localIndex = view.localSeatIndex;
        const actingIndex = view.actingSeatIndex;
        const anotherSeatActing = actingIndex !== null && actingIndex !== localIndex;
        const actingLabel = view.actingSeatLabel ?? (actingIndex !== null ? `Seat ${actingIndex + 1}` : "");
        let status = baseStatus;

        if (view.watchingUntilNextRound) {
            status = "Watching until next round";
        } else if (phase === "Betting") {
            status = !view.canBet && !view.canPass ? "Bet placed — waiting for table..." : "Betting";
        } else if (phase === "Insurance") {
            if (this.session.isInsuranceOfferOpen()) {
                status = "Insurance Available";
            } else if (anotherSeatActing) {
                status = `Waiting for ${actingLabel}...`;
            } else {
                status = "Insurance";
            }
        } else if (phase === "PlayerTurns") {
            if (anotherSeatActing) {
                status = `Waiting for ${actingLabel}...`;
            }
        } else if (phase === "Dealing") {
            if (status.length === 0) {
                status = "Dealing Cards...";
            }
        } else if (phase === "DealerTurn") {
            if (status.length === 0) {
                status = "Dealer's Turn";
            }
        } else if (anotherSeatActing) {
            status = `Waiting for ${actingLabel}...`;
        }

        if (
            (phase === "Betting" || phase === "Insurance" || phase === "PlayerTurns") &&
            view.phaseRemainingMs !== null
        ) {
            const seconds = Math.max(0, Math.ceil(view.phaseRemainingMs / 1000));
            status = status.length > 0 ? `${status} · ${seconds}s` : `${seconds}s`;
        }
        return status;
    }

    private updateConnectionBanner(view: OnlineHudState): void {
        const banner = this.connectionBanner;
        const messageText = this.connectionMessageText;
        if (banner === null || messageText === null) {
            return;
        }

        let connectionMessage: string | null = null;
        let showPlaySolo = false;
        switch (view.connectionStatus) {
            case "reconnecting":
                connectionMessage = "Reconnecting...";
                break;
            case "table_busy":
                connectionMessage = "Table Busy — try again or play Solo";
                showPlaySolo = true;
                break;
            case "version_mismatch":
                connectionMessage = "Update Required — reload app";
                break;
            case "session_replaced":
                connectionMessage = "Session Moved to Another Tab";
                showPlaySolo = true;
                break;
            case "offline":
                connectionMessage = "Offline — Solo Play Available";
                showPlaySolo = true;
                break;
            case "connecting":
                connectionMessage = "Connecting...";
                break;
            case "connected":
            case "disconnected":
                connectionMessage = null;
                break;
        }

        const errorText = view.lastErrorMessage;
        if (errorText === null) {
            this.lastObservedError = null;
            this.isErrorExpired = false;
        } else if (errorText !== this.lastObservedError) {
            this.lastObservedError = errorText;
            this.lastErrorShownAtMs = performance.now();
            this.isErrorExpired = false;
        } else if (!this.isErrorExpired && performance.now() - this.lastErrorShownAtMs >= ERROR_DISPLAY_MS) {
            this.isErrorExpired = true;
        }
        const showError = connectionMessage === null && errorText !== null && !this.isErrorExpired;
        const message = connectionMessage ?? (showError ? errorText : null);
        if (message === null) {
            banner.isVisible = false;
            return;
        }

        messageText.text = message;
        const showButton = connectionMessage !== null && showPlaySolo && this.onReturnToSolo !== undefined;
        if (this.connectionPlaySoloButton !== null) {
            this.connectionPlaySoloButton.isVisible = showButton;
        }
        if (this.connectionPlaySoloSpacer !== null) {
            this.connectionPlaySoloSpacer.isVisible = showButton;
        }
        const subtle = view.connectionStatus === "connecting" || view.connectionStatus === "reconnecting";
        banner.color = showError ? Theme.color.danger : Theme.color.border;
        messageText.color = showError ? Theme.color.text : subtle ? Theme.color.textMuted : Theme.color.text;
        banner.isVisible = true;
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

function createReadout(name: string, caption: TextBlock, value: TextBlock): StackPanel {
    const readout = new StackPanel(name);
    readout.height = "56px";
    readout.addControl(caption);
    readout.addControl(value);
    return readout;
}

function createCaption(name: string, text: string): TextBlock {
    const caption = new TextBlock(name, text);
    caption.color = Theme.color.brass;
    caption.fontFamily = Theme.displayFontFamily;
    caption.fontSize = 12;
    caption.height = "16px";
    caption.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    return caption;
}

function createReadoutValue(name: string, text: string): TextBlock {
    const value = new TextBlock(name, text);
    value.color = Theme.color.text;
    value.fontFamily = Theme.displayFontFamily;
    value.fontSize = 24;
    value.height = "32px";
    value.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    return value;
}
