import { loadWithRetries } from "../utils/loadWithRetries";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";

/** Solo services and the rules are local. Only an explicit online request starts a session. */
export function openCashier(
    onClose: () => void,
    hold: { until: number; returnToTable: () => void } | null,
): ModalDialog {
    const content = createElement("div", "cashier");
    let clock: number | undefined;
    if (hold) {
        const row = createElement("div", "debug-prompt-buttons");
        const back = createButton("debug-prompt-confirm", "Return to Table", () => {
            dialog.close();
            hold.returnToTable();
        });
        back.autofocus = true;
        const timer = createElement("p");
        timer.setAttribute("role", "timer");
        row.append(back, timer);
        content.append(row);
        const tick = (): void => {
            const seconds = Math.ceil((hold.until - Date.now()) / 1000);
            timer.textContent = seconds > 0 ? "Seat reserved for " + seconds + "s" : "Seat hold expired.";
            if (seconds <= 0) {
                back.disabled = true;
                window.clearInterval(clock);
            }
        };
        clock = window.setInterval(tick, 500);
        tick();
    }
    const services = createElement("div", "", "Opening the Cashier...");
    content.append(services);
    const dialog = new ModalDialog({
        title: "Cashier & Concierge",
        closeLabel: "Close Cashier",
        widthPx: 660,
        content,
        isCloseKey: () => false,
        onClose: () => {
            window.clearInterval(clock);
            onClose();
        },
    });
    // Keep the return button available even if an update interrupts the download.
    void loadWithRetries(() => import(/* webpackChunkName: "game-cashier" */ "./CashierServices")).then(
        ({ showServices }) => {
            if (!services.isConnected) return;
            services.replaceChildren();
            showServices(services, () => dialog.close());
        },
        () => {
            services.textContent = "Could not load the Cashier. Close and reopen it to try again.";
        },
    );
    return dialog;
}
