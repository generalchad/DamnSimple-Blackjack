// src/debug/DebugDialogs.ts
import { DebugManager } from "./DebugManager";
import { BlackjackGame, PlayerHandInfo } from "../game/BlackjackGame";
import { Card } from "../game/Card";
import { GameResult } from "../game/GameState";
import { HandEvaluator } from "../game/rules/HandEvaluator";
import { Theme } from "../ui/Theme";
import { DynamicDialog } from "../ui/factories/DialogFactory";

/**
 * A dialog that displays the current hands and history for debugging.
 */
export class DebugHandDisplayDialog extends DynamicDialog {
    private blackjackGame: BlackjackGame;
    private handHistory: { playerHands: PlayerHandInfo[]; dealer: Card[] }[] = [];
    private readonly MAX_HISTORY_ENTRIES = 10;
    private historyIndex: number = -1;
    private lastPlayerHands: PlayerHandInfo[] = [];
    private lastDealerHand: Card[] = [];

    constructor(blackjackGame: BlackjackGame, onToggle: () => void) {
        super("blackjack-debug-hand-display", "Current Hands", { left: "10px", top: "10px" }, onToggle);
        this.blackjackGame = blackjackGame;
        this.dialogElement.classList.remove("bj-dialog-draggable"); // The whole window is draggable
        this.dialogElement.classList.add("debug-window-base"); // Use old class for specific styling
        this.dialogElement.onmousedown = (e) => this.onDragStart(e, this.dialogElement);
    }

    public recordHandHistory(playerHands: PlayerHandInfo[], dealerHand: Card[]): void {
        if (playerHands.length > 0 || dealerHand.length > 0) {
            const clonedPlayerHands = playerHands.map((hand) => ({ ...hand, cards: [...hand.cards] }));
            this.handHistory.unshift({ playerHands: clonedPlayerHands, dealer: [...dealerHand] });
            if (this.handHistory.length > this.MAX_HISTORY_ENTRIES) {
                this.handHistory.pop();
            }
        }
    }

    public resetHistory(): void {
        this.handHistory = [];
        this.historyIndex = -1;
        this.lastPlayerHands = [];
        this.lastDealerHand = [];
    }

    public update(): void {
        const isHistoryView = this.historyIndex > -1;
        let playerHands: PlayerHandInfo[];
        let dealerHand: Card[];
        let titleText: string;

        if (isHistoryView) {
            const historicalState = this.handHistory[this.historyIndex];
            playerHands = historicalState.playerHands;
            dealerHand = historicalState.dealer;
            titleText = `History (${this.historyIndex + 1}/${this.handHistory.length})`;
        } else {
            playerHands = this.blackjackGame.getPlayerHands();
            dealerHand = this.blackjackGame.getDealerHand();
            titleText = "Current Hands";
        }

        // Update header
        const titleSpan = this.dialogElement.querySelector(".bj-dialog-title") as HTMLElement;
        if (titleSpan) titleSpan.textContent = titleText;

        // Clear and rebuild content
        this.contentElement.innerHTML = "";
        this.buildNavControls(isHistoryView);

        const dealerSection = document.createElement("div");
        // Add margin to the bottom of the dealer section to prevent overlap
        // with an active player hand's box-shadow or border.
        dealerSection.style.marginBottom = "10px";
        this.renderHandInContainer("Dealer", dealerHand, this.lastDealerHand, isHistoryView, dealerSection);
        this.contentElement.appendChild(dealerSection);

        // Determine how many player hands will actually be displayed
        const displayablePlayerHandsInfo = playerHands
            .map((pHandInfo, index) => ({
                pHandInfo,
                index,
                shouldDisplay: index === 0 || pHandInfo.bet > 0,
            }))
            .filter((item) => item.shouldDisplay);

        const numDisplayablePlayerHands = displayablePlayerHandsInfo.length;

        displayablePlayerHandsInfo.forEach((item) => {
            const { pHandInfo, index } = item;
            const lastPHandInfo = !isHistoryView ? this.lastPlayerHands.find((h) => h.id === pHandInfo.id) : undefined;
            this.renderPlayerHandInContainer(
                pHandInfo,
                lastPHandInfo,
                isHistoryView,
                this.contentElement,
                index,
                numDisplayablePlayerHands,
            );
        });

        if (!isHistoryView) {
            this.lastPlayerHands = playerHands.map((h) => ({ ...h, cards: [...h.cards] }));
            this.lastDealerHand = [...dealerHand];
        }
    }

    private buildNavControls(isHistoryView: boolean): void {
        const header = this.dialogElement.querySelector(".bj-dialog-header");
        if (!header) return;

        let navContainer = header.querySelector(".debug-header-nav") as HTMLElement;
        if (navContainer) navContainer.remove();

        navContainer = document.createElement("div");
        navContainer.className = "debug-header-nav";

        const createNavButton = (text: string, onClick: () => void, disabled: boolean = false): HTMLButtonElement => {
            const button = document.createElement("button");
            button.innerHTML = text;
            button.onclick = onClick;
            button.disabled = disabled;
            return button;
        };

        if (isHistoryView) {
            navContainer.appendChild(
                createNavButton("ðŸ &nbsp;Current", () => {
                    this.historyIndex = -1;
                    this.update();
                }),
            );
        }
        if (this.historyIndex > -1) {
            navContainer.appendChild(
                createNavButton(
                    "Next â†’",
                    () => {
                        if (this.historyIndex > 0) this.historyIndex--;
                        this.update();
                    },
                    this.historyIndex === 0,
                ),
            );
        }
        if (this.historyIndex < this.handHistory.length - 1) {
            navContainer.appendChild(
                createNavButton(
                    "â† Prev",
                    () => {
                        if (this.historyIndex < this.handHistory.length - 1) this.historyIndex++;
                        this.update();
                    },
                    this.historyIndex === this.handHistory.length - 1 && this.historyIndex !== -1,
                ),
            );
        }
        if (this.handHistory.length > 0 && this.historyIndex === -1) {
            navContainer.appendChild(
                createNavButton("â† Prev", () => {
                    this.historyIndex = 0;
                    this.update();
                }),
            );
        }

        // Insert nav before the close button
        const closeButton = header.querySelector(".bj-dialog-close-button");
        if (closeButton) {
            header.insertBefore(navContainer, closeButton);
        } else {
            header.appendChild(navContainer);
        }
    }

    private createCardElement(card: Card, isNew: boolean): HTMLElement {
        const container = document.createElement("div");
        container.className = "debug-card-container";
        const cardEl = document.createElement("playing-card");
        cardEl.setAttribute("cid", card.getCid());
        if (isNew) {
            cardEl.classList.add("card-dealt");
            setTimeout(() => cardEl.classList.remove("card-dealt"), 500);
        }
        container.appendChild(cardEl);
        const indicator = document.createElement("span");
        indicator.className = "debug-card-indicator";
        indicator.innerHTML = card.isFaceUp() ? `ðŸ‘ï¸` : `â“`;
        if (!card.isFaceUp()) indicator.style.color = Theme.color.textMuted;
        container.appendChild(indicator);
        return container;
    }

    private renderHandInContainer(
        title: string,
        currentHand: Card[],
        lastHand: Card[],
        isHistoryView: boolean,
        parentElement: HTMLElement,
    ): void {
        const section = document.createElement("div");
        const headerEl = document.createElement("h4");
        let headerText = title;
        if (currentHand) {
            headerText += ` (Score: ${HandEvaluator.calculateScore(currentHand).score})`;
        }
        headerEl.textContent = headerText;
        // Reduced top margin from 10px to 5px
        Object.assign(headerEl.style, {
            margin: "5px 0 5px 0",
            borderBottom: `1px solid ${Theme.color.border}`,
            paddingBottom: "3px",
        });
        section.appendChild(headerEl);

        const container = document.createElement("div");
        Object.assign(container.style, { display: "flex", flexWrap: "wrap", gap: "5px" });
        section.appendChild(container);
        parentElement.appendChild(section);

        const currentCardIds = new Set(currentHand.map((c) => c.getUniqueId()));
        const lastCardIds = new Set(lastHand.map((c) => c.getUniqueId()));

        if (!isHistoryView) {
            [...lastHand].reverse().forEach((card) => {
                if (!currentCardIds.has(card.getUniqueId())) {
                    const discardedEl = this.createCardElement(card, false);
                    discardedEl.classList.add("card-discarded");
                    container.appendChild(discardedEl);
                    setTimeout(() => discardedEl.remove(), 500);
                }
            });
        }
        [...currentHand].reverse().forEach((card) => {
            const isNew = !isHistoryView && !lastCardIds.has(card.getUniqueId());
            container.appendChild(this.createCardElement(card, isNew));
        });
        if (currentHand.length === 0 && (isHistoryView || lastHand.length === 0)) {
            container.textContent = "No cards";
        }
    }

    private renderPlayerHandInContainer(
        playerHandInfo: PlayerHandInfo,
        lastPlayerHandInfo: PlayerHandInfo | undefined,
        isHistoryView: boolean,
        parentElement: HTMLElement,
        handIndex: number,
        numDisplayablePlayerHands: number,
    ): void {
        const section = document.createElement("div");
        section.className = "debug-player-hand-section";
        if (!isHistoryView && handIndex === this.blackjackGame.getActivePlayerHandIndex()) {
            section.classList.add("active-hand");
        }
        const headerEl = document.createElement("h4");

        let title: string;
        if (handIndex === 0 && numDisplayablePlayerHands === 1) {
            title = "Player Hand";
        } else {
            title = `Player Hand ${handIndex}`;
        }

        if (playerHandInfo) {
            title += ` (Bet: ${playerHandInfo.bet}, Score: ${HandEvaluator.calculateScore(playerHandInfo.cards).score}, Result: ${GameResult[playerHandInfo.result]}, Resolved: ${playerHandInfo.isResolved})`;
        }
        headerEl.textContent = title;
        Object.assign(headerEl.style, {
            margin: "10px 0 5px 0",
            borderBottom: `1px solid ${Theme.color.border}`,
            paddingBottom: "3px",
        });
        section.appendChild(headerEl);

        const container = document.createElement("div");
        Object.assign(container.style, { display: "flex", flexWrap: "wrap", gap: "5px" });
        section.appendChild(container);
        parentElement.appendChild(section);

        const currentCards = playerHandInfo.cards;
        const lastCards = lastPlayerHandInfo ? lastPlayerHandInfo.cards : [];
        const currentCardIds = new Set(currentCards.map((c) => c.getUniqueId()));
        const lastCardIds = new Set(lastCards.map((c) => c.getUniqueId()));

        if (!isHistoryView) {
            [...lastCards].reverse().forEach((card) => {
                if (!currentCardIds.has(card.getUniqueId())) {
                    const discardedEl = this.createCardElement(card, false);
                    discardedEl.classList.add("card-discarded");
                    container.appendChild(discardedEl);
                    setTimeout(() => discardedEl.remove(), 500);
                }
            });
        }
        [...currentCards].reverse().forEach((card) => {
            const isNew = !isHistoryView && !lastCardIds.has(card.getUniqueId());
            container.appendChild(this.createCardElement(card, isNew));
        });
        if (currentCards.length === 0 && (isHistoryView || lastCards.length === 0)) {
            container.textContent = "No cards";
        }
    }
}

/**
 * A dialog that displays the current cards in the deck for debugging.
 */
export class DeckInspectorDialog extends DynamicDialog {
    private blackjackGame: BlackjackGame;

    constructor(blackjackGame: BlackjackGame, onToggle: () => void) {
        super("blackjack-deck-inspector", "Deck Inspector", { left: "10px", top: "450px" }, onToggle);
        this.blackjackGame = blackjackGame;
        this.dialogElement.style.width = "420px"; // Accommodate 6 cards + gap
        this.dialogElement.style.maxHeight = "80vh";
        this.contentElement.style.maxHeight = "calc(80vh - 50px)"; // Adjust for header
    }

    public update(): void {
        const deckCards = this.blackjackGame.getHandManager().getDeckCards();
        const titleSpan = this.dialogElement.querySelector(".bj-dialog-title") as HTMLElement;
        if (titleSpan) {
            titleSpan.textContent = `Deck Inspector (${deckCards.length} cards)`;
        }

        this.contentElement.innerHTML = "";
        const grid = document.createElement("div");
        grid.className = "deck-inspector-grid";

        deckCards.forEach((card) => {
            grid.appendChild(this.createCardElement(card));
        });

        this.contentElement.appendChild(grid);
    }

    private createCardElement(card: Card): HTMLElement {
        const container = document.createElement("div");
        container.className = "debug-card-container";
        const cardEl = document.createElement("playing-card");
        cardEl.setAttribute("cid", card.getCid());
        container.appendChild(cardEl);
        return container;
    }
}

/**
 * A dialog that shows the main debug menu with actions and scenarios.
 */
export class DebugMenuDialog extends DynamicDialog {
    private debugManager: DebugManager;
    private openSubMenu: HTMLElement | null = null;
    private activeSubMenuTrigger: HTMLElement | null = null;
    private boundHandleSubMenuAccessKeys: (event: KeyboardEvent) => void;
    private hoverOpenTimer: number | null = null;
    private hoverCloseTimer: number | null = null;
    private readonly HOVER_OPEN_DELAY = 350;
    private readonly HOVER_CLOSE_DELAY = 250;

    constructor(debugManager: DebugManager) {
        super("blackjack-debug-menu", "Debug Menu", { left: "calc(100vw - 270px)", top: "10px" }, () =>
            debugManager.toggleDebugMenu(false),
        );
        this.debugManager = debugManager;
        this.boundHandleSubMenuAccessKeys = this.handleSubMenuAccessKeys.bind(this);
        this.dialogElement.classList.remove("bj-dialog-draggable");
        this.dialogElement.classList.add("debug-window-base");
        this.dialogElement.style.minWidth = "220px";
        this.dialogElement.style.maxWidth = "280px";
        this.buildContent();
        document.addEventListener("click", this.handleGlobalClick.bind(this), true);
    }

    private buildContent(): void {
        this.contentElement.className = "debug-menu-button-container";

        const createButton = (text: string, action: () => void) => {
            const button = document.createElement("button");
            button.className = "debug-menu-button";
            button.textContent = text;
            button.onclick = (e) => {
                e.stopPropagation();
                action();
            };
            this.contentElement.appendChild(button);
        };
        const createSeparator = () => {
            const separator = document.createElement("div");
            separator.className = "debug-menu-separator";
            this.contentElement.appendChild(separator);
        };

        this.createDropdownButton(
            "Start Scenario â–¸",
            [
                { text: "Start Hand (Normal)", action: () => this.debugManager.debugStartNormalHand(), accessKey: "N" },
                {
                    text: "Start Split Hand Pair",
                    action: () => this.debugManager.debugStartSplitHand(),
                    accessKey: "S",
                },
                {
                    text: "Start Insurance Hand",
                    action: () => this.debugManager.debugStartInsuranceHand(),
                    accessKey: "I",
                },
            ],
            this.contentElement,
            false,
        );
        createSeparator();
        createButton("Toggle Card Debug Window", () => this.debugManager.toggleHandDisplay());
        createButton("Reveal Dealer Hole Card", () => this.debugManager.revealDealerHole());
        this.createDropdownButton(
            "Manage Deck â–¸",
            [
                { text: "Deck Inspector", action: () => this.debugManager.toggleDeckInspector(), accessKey: "D" },
                { text: "Force Reshuffle Deck", action: () => this.debugManager.forceReshuffle(), accessKey: "R" },
                { text: "Set Deck to all 2s", action: () => this.debugManager.setDeckToTwos(), accessKey: "2" },
            ],
            this.contentElement,
            false,
        );
        createButton("Reset Game", () => this.debugManager.resetGame());
        createSeparator();
        this.createDropdownButton(
            "Manage Funds â–¸",
            [
                { text: "Set Player Funds...", action: () => this.debugManager.setFunds(), accessKey: "F" },
                { text: "Reset Player Bank", action: () => this.debugManager.resetFunds(), accessKey: "R" },
            ],
            this.contentElement,
            false,
        );
        createSeparator();
        this.createDropdownButton(
            "Force Outcome â–¸",
            [
                {
                    text: "Force Player Win (Active Hand)",
                    action: () => this.debugManager.forceWin(true),
                    accessKey: "P",
                },
                {
                    text: "Force Dealer Win (Active Hand)",
                    action: () => this.debugManager.forceWin(false),
                    accessKey: "D",
                },
                { text: "Force Push (Active Hand)", action: () => this.debugManager.forcePush(), accessKey: "U" },
            ],
            this.contentElement,
            false,
        );
        createSeparator();
        this.createDropdownButton(
            "Diagnose Visuals â–¸",
            [
                {
                    text: "Log Scene Render Order",
                    action: () => this.debugManager.logSceneRenderOrder(),
                    accessKey: "O",
                },
                {
                    text: "Toggle Card Depth Write",
                    action: () => this.debugManager.toggleCardDepthWrite(),
                    accessKey: "W",
                },
                { text: "Log Player Hand 0 Visuals", action: () => this.debugManager.logHandVisuals(true, 0) },
                { text: "Log Player Hand 1 Visuals", action: () => this.debugManager.logHandVisuals(true, 1) },
                { text: "Log Player Hand 2 Visuals", action: () => this.debugManager.logHandVisuals(true, 2) },
                { text: "Log Player Hand 3 Visuals", action: () => this.debugManager.logHandVisuals(true, 3) },
                { text: "Log Dealer Hand Visuals", action: () => this.debugManager.logHandVisuals(false, 0) },
            ],
            this.contentElement,
            false,
        );
    }

    private handleGlobalClick = (event: MouseEvent): void => {
        if (this.openSubMenu) {
            const target = event.target as HTMLElement;
            if (
                (this.activeSubMenuTrigger && this.activeSubMenuTrigger.contains(target)) ||
                this.openSubMenu.contains(target)
            ) {
                return;
            }
            this.closeOpenSubMenuAndCleanup(true);
        }
    };

    private formatTextWithAccessKey(text: string, accessKey?: string): string {
        if (!accessKey || accessKey.length !== 1) return text;
        const keyIndex = text.toLowerCase().indexOf(accessKey.toLowerCase());
        if (keyIndex === -1) return text;
        return `${text.substring(0, keyIndex)}<u>${text.substring(keyIndex, keyIndex + 1)}</u>${text.substring(keyIndex + 1)}`;
    }

    private closeOpenSubMenuAndCleanup(removeFromDom: boolean): void {
        this.clearHoverTimers();
        if (this.openSubMenu) {
            document.removeEventListener("keydown", this.boundHandleSubMenuAccessKeys);
            if (removeFromDom && this.openSubMenu.parentNode === this.dialogElement) {
                // Changed from document.body
                this.dialogElement.removeChild(this.openSubMenu); // Changed from document.body
            }
            this.openSubMenu.style.display = "none";
            this.openSubMenu = null;
            this.activeSubMenuTrigger = null;
        }
    }

    private handleSubMenuAccessKeys(event: KeyboardEvent): void {
        if (!this.openSubMenu) return;
        this.clearHoverTimers();
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            const triggerToFocus = this.activeSubMenuTrigger;
            this.closeOpenSubMenuAndCleanup(true);
            triggerToFocus?.focus();
            return;
        }
        if (event.key === "Tab") {
            event.preventDefault();
            event.stopPropagation();
            const focusableItems = Array.from(
                this.openSubMenu.querySelectorAll(".debug-submenu-button"),
            ) as HTMLElement[];
            if (focusableItems.length === 0) return;
            let currentIndex = focusableItems.indexOf(document.activeElement as HTMLElement);
            currentIndex =
                (event.shiftKey ? currentIndex - 1 + focusableItems.length : currentIndex + 1) % focusableItems.length;
            focusableItems[currentIndex]?.focus();
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const pressedKey = event.key.toLowerCase();
        for (const child of Array.from(this.openSubMenu.children)) {
            const button = child as HTMLElement;
            if (button.dataset.accessKey === pressedKey) {
                event.preventDefault();
                event.stopPropagation();
                button.click();
                return;
            }
        }
    }

    private clearHoverTimers(): void {
        if (this.hoverOpenTimer) clearTimeout(this.hoverOpenTimer);
        if (this.hoverCloseTimer) clearTimeout(this.hoverCloseTimer);
        this.hoverOpenTimer = null;
        this.hoverCloseTimer = null;
    }

    private openSubMenuLogic(subMenu: HTMLElement, triggerButton: HTMLElement, openLeft: boolean): void {
        this.clearHoverTimers();
        if (this.openSubMenu === subMenu && subMenu.style.display === "block") return;
        if (this.openSubMenu && this.openSubMenu !== subMenu) this.closeOpenSubMenuAndCleanup(true);

        // Ensure submenu is a child of the dialog element
        if (subMenu.parentNode !== this.dialogElement) {
            if (subMenu.parentNode) {
                // If parented elsewhere, remove it first
                subMenu.parentNode.removeChild(subMenu);
            }
            this.dialogElement.appendChild(subMenu);
        }

        subMenu.style.visibility = "hidden"; // Calculate size before making visible
        subMenu.style.display = "block";
        subMenu.style.position = "absolute"; // Position relative to dialogElement

        const triggerRect = triggerButton.getBoundingClientRect();
        const dialogRect = this.dialogElement.getBoundingClientRect();
        const subMenuWidth = subMenu.offsetWidth;
        const subMenuHeight = subMenu.offsetHeight;
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // Calculate target viewport top for the submenu
        let targetVPTop = triggerRect.top;
        if (targetVPTop + subMenuHeight > viewportHeight) {
            targetVPTop = viewportHeight - subMenuHeight;
        }
        targetVPTop = Math.max(0, targetVPTop); // Clamp to viewport top edge

        // Calculate target viewport left for the submenu using original logic structure
        let targetVPLeftCandidate;
        if (openLeft) {
            if (triggerRect.left - subMenuWidth >= 0) {
                targetVPLeftCandidate = triggerRect.left - subMenuWidth;
            } else {
                // Fallback to opening right if opening left goes off-screen
                targetVPLeftCandidate = triggerRect.right;
            }
        } else {
            // Default is to open right
            if (triggerRect.right + subMenuWidth <= viewportWidth) {
                targetVPLeftCandidate = triggerRect.right;
            } else {
                // Fallback to opening left if opening right goes off-screen
                targetVPLeftCandidate = triggerRect.left - subMenuWidth;
            }
        }

        // Clamp the candidate to ensure it's within viewport boundaries
        const targetVPLeft = Math.max(0, Math.min(targetVPLeftCandidate, viewportWidth - subMenuWidth));

        // Convert viewport-relative coordinates to dialog-relative coordinates
        subMenu.style.top = `${targetVPTop - dialogRect.top}px`;
        subMenu.style.left = `${targetVPLeft - dialogRect.left}px`;

        subMenu.style.visibility = "visible";
        this.openSubMenu = subMenu;
        this.activeSubMenuTrigger = triggerButton;
        document.addEventListener("keydown", this.boundHandleSubMenuAccessKeys);
        if (document.activeElement === triggerButton) {
            (subMenu.querySelector(".debug-submenu-button") as HTMLElement)?.focus();
        }
    }

    private createDropdownButton(
        mainButtonText: string,
        items: { text: string; action: () => void; accessKey?: string }[],
        parentContainer: HTMLElement,
        openLeft: boolean,
    ): void {
        const group = document.createElement("div");
        group.className = "debug-menu-button-group";
        const mainButton = document.createElement("button");
        mainButton.className = "debug-menu-button";
        mainButton.textContent = mainButtonText;
        const subMenu = document.createElement("div");
        subMenu.className = "debug-submenu";
        items.forEach((item) => {
            const subButton = document.createElement("button");
            subButton.className = "debug-submenu-button";
            subButton.innerHTML = this.formatTextWithAccessKey(item.text, item.accessKey);
            if (item.accessKey) subButton.dataset.accessKey = item.accessKey.toLowerCase();
            subButton.onclick = (e) => {
                e.stopPropagation();
                this.clearHoverTimers();
                item.action();
                this.closeOpenSubMenuAndCleanup(true);
            };
            subMenu.appendChild(subButton);
        });
        mainButton.onclick = (e) => {
            e.stopPropagation();
            this.clearHoverTimers();
            // Always call openSubMenuLogic.
            // It handles closing other submenus or returning if this one is already open.
            this.openSubMenuLogic(subMenu, mainButton, openLeft);
        };
        mainButton.onmouseenter = () => {
            this.clearHoverTimers();
            this.hoverOpenTimer = window.setTimeout(
                () => this.openSubMenuLogic(subMenu, mainButton, openLeft),
                this.HOVER_OPEN_DELAY,
            );
        };
        mainButton.onmouseleave = () => {
            this.clearHoverTimers();
            this.hoverCloseTimer = window.setTimeout(() => {
                if (this.openSubMenu === subMenu && !subMenu.matches(":hover")) this.closeOpenSubMenuAndCleanup(true);
            }, this.HOVER_CLOSE_DELAY);
        };
        subMenu.onmouseenter = () => this.clearHoverTimers();
        subMenu.onmouseleave = () => {
            this.clearHoverTimers();
            this.hoverCloseTimer = window.setTimeout(() => {
                if (this.openSubMenu === subMenu) this.closeOpenSubMenuAndCleanup(true);
            }, this.HOVER_CLOSE_DELAY);
        };
        group.appendChild(mainButton);
        parentContainer.appendChild(group);
    }

    public override dispose(): void {
        this.closeOpenSubMenuAndCleanup(true);
        document.removeEventListener("click", this.handleGlobalClick, true);
        super.dispose();
    }
}
