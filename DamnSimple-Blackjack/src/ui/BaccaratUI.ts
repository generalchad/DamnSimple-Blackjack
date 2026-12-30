import { totalChips } from "../games/baccarat/rules/BaccaratBets";
import { baccaratMessage, BaccaratPhase, BaccaratView, describeBaccarat } from "./BaccaratMessages";
import { FeltPanel, FeltTableUI } from "./FeltTableUI";
import type { TableViewSwitch } from "./factories/ThemedControls";
import type { HudHost } from "./HudHost";
import type { FeltShortcut } from "./Shortcuts";

const DEAL_LABELS: Readonly<Record<BaccaratPhase, string>> = {
    betting: "Deal",
    dealing: "Hurry",
    result: "Deal Again",
};

/** The panels of a Baccarat table. */
export class BaccaratUI extends FeltTableUI<BaccaratView> {
    protected readonly messageOf = baccaratMessage;
    protected readonly describe = describeBaccarat;

    constructor(
        hud: HudHost,
        onCommand: (command: FeltShortcut) => void,
        onOpenSettings: () => void,
        view: TableViewSwitch,
    ) {
        super("BaccaratUI", hud, onCommand, onOpenSettings, undefined, view);
    }

    protected panelOf({ phase, outcome, bets, shownCents, chip, canAdd, canDeal }: BaccaratView): FeltPanel {
        const isDealing = phase === "dealing";
        const betChips = totalChips(bets);
        return {
            betChips,
            shownCents,
            wonCents: Math.max(0, outcome?.netCents ?? 0),
            chip,
            clearLabel: phase === "result" ? "New Bets" : "Clear",
            playLabel: DEAL_LABELS[phase],
            isOpen: !isDealing,
            canHurry: isDealing,
            canAdd: canAdd || phase === "result",
            canClear: phase === "result" || (phase === "betting" && betChips > 0),
            // While the cards come out, another press hurries them.
            canPlay: isDealing || canDeal,
        };
    }
}
