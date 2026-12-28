import { formatCents, formatChips } from "../core/Money";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import { Constants } from "../Constants";
import { isStationKind, STATION_KINDS } from "../casino/floor/StationKinds";
import { GameStorage } from "../game/GameStorage";
import { getMultiplayerServiceUrl } from "../online/ClientConfig";
import {
    bootstrapOnlineSession,
    redeemOnlineRecoveryCode,
    requestConciergeGrant,
    requestRecoveryCode,
} from "../online/OnlineHttpClient";
import { gameRules } from "./GameRules";
import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement } from "./factories/ModalDialog";
import { showRecoveryCodeDisplay, showRecoveryCodeRedeem } from "./factories/RecoveryDialog";

const CASHIER_CSS = `
.cashier h3 { margin: 12px 0 6px; color: var(--bj-brass); font: 20px var(--bj-display-font); }
.cashier p { margin: 6px 0 10px; line-height: 1.4; }
.cashier-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.cashier-actions button, .cashier summary {
    cursor: pointer; background: var(--bj-raised); border: 2px solid var(--bj-border);
    border-radius: 14px; padding: 10px 14px; min-height: 44px; box-sizing: border-box;
}
.cashier-actions button:first-child { border-color: var(--bj-accent); }
.cashier-actions button:disabled { opacity: .65; cursor: default; }
.cashier-actions button:enabled:hover, .cashier summary:hover { background: var(--bj-hover); }
.cashier details { margin: 5px 0; }
.cashier li { margin: 6px 0; }
.cashier-win { color: var(--bj-mustard); font: 20px var(--bj-display-font); text-shadow: 0 0 12px var(--bj-glow-bulb); }
@media (prefers-reduced-motion: no-preference) {
    .cashier-win { animation: cashier-glow .45s ease-out; }
    @keyframes cashier-glow { from { transform: translateY(6px); opacity: .3; } }
}
`;

function appendRules(content: HTMLElement): void {
    content.append(createElement("h3", "", "Game Rules"));
    for (const kind of Object.keys(STATION_KINDS)) {
        if (!isStationKind(kind)) continue;
        const rules = gameRules(kind, new CasinoWalletStorage().loadRules(kind));
        if (rules === null) continue;
        const details = createElement("details");
        const list = createElement("ul");
        list.append(...rules.map((rule) => createElement("li", "", rule)));
        details.append(createElement("summary", "", STATION_KINDS[kind].name), list);
        content.append(details);
    }
}

function feedback(): HTMLElement {
    const status = createElement("p");
    status.setAttribute("role", "status");
    return status;
}

function celebrate(status: HTMLElement, message: string): void {
    status.className = "cashier-win";
    status.textContent = "✦  " + message + "  ✦";
}

function appendSolo(content: HTMLElement): void {
    const target = Constants.DEFAULT_FUNDS;
    const status = feedback();
    const row = createElement("div", "cashier-actions");
    const grant = createButton("", "Get Solo Chips", () => {
        // Another tab may have won since the player opened the desk.
        if (GameStorage.loadFunds(target) < target) {
            GameStorage.saveFunds(target);
            if (GameStorage.loadFunds(0) !== target) {
                status.textContent = "Could not save your chips. Check browser storage and try again.";
                return;
            }
            celebrate(status, "Refilled! You have " + target.toLocaleString() + " solo chips.");
        } else {
            status.textContent = "You already have enough solo chips.";
        }
        grant.disabled = true;
    });
    const balance = GameStorage.loadFunds(target);
    grant.disabled = balance >= target;
    status.textContent =
        "You have " + formatChips(balance, "") + " solo chips. Refill to " + target.toLocaleString() + " for free.";
    row.append(grant);
    content.append(createElement("h3", "", "Solo"), status, row);
}

async function collectOnlineChips(service: string, status: HTMLElement): Promise<void> {
    status.className = "";
    status.textContent = "Checking your online chips…";
    const result = await requestConciergeGrant(service);
    if (result.ok) {
        celebrate(status, "Refilled! Online wallet " + formatCents(result.balanceCents, "") + " chips.");
    } else if (result.error === "COOLDOWN" && result.cooldownEndsAtMs !== undefined) {
        status.textContent = "Try again at " + new Date(result.cooldownEndsAtMs).toLocaleTimeString() + ".";
    } else if (result.error === "NOT_BROKE") {
        status.textContent = "You have enough online chips, including your bets.";
    } else {
        status.textContent = "Could not reach the online Cashier. Please try again.";
    }
}

function appendOnline(content: HTMLElement, service: string, close: () => void): void {
    const row = createElement("div", "cashier-actions");
    const status = feedback();
    status.textContent =
        "Free below 100 chips including bets, once every two minutes. A new recovery code replaces your previous one.";
    const run = async (action: () => Promise<void>): Promise<void> => {
        const buttons = row.querySelectorAll("button");
        buttons.forEach((button) => (button.disabled = true));
        const session = await bootstrapOnlineSession(service);
        if (!session.ok) {
            status.textContent = "Cannot open your online session. Try again later.";
        } else if (row.isConnected) {
            await action();
        }
        buttons.forEach((button) => (button.disabled = false));
    };
    row.append(
        createButton("", "Get Online Chips", () => void run(() => collectOnlineChips(service, status))),
        createButton(
            "",
            "Get Recovery Code",
            () =>
                void run(async () => {
                    const result = await requestRecoveryCode(service);
                    if (result.ok) {
                        close();
                        showRecoveryCodeDisplay(result.recoveryCode);
                    } else {
                        status.textContent = "Could not get a recovery code. Please try again.";
                    }
                }),
        ),
        createButton("", "Redeem Recovery Code", () => {
            close();
            showRecoveryCodeRedeem((code) => redeemOnlineRecoveryCode(service, code));
        }),
    );
    content.append(createElement("h3", "", "Online"), status, row);
}

export function showServices(content: HTMLElement, close: () => void): void {
    injectStyles("cashier-styles", CASHIER_CSS);
    appendSolo(content);
    const service = getMultiplayerServiceUrl();
    if (service !== null) appendOnline(content, service, close);
    appendRules(content);
}
