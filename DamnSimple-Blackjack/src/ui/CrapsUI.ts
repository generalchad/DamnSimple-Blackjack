import { totalChips } from "../core/SharedBets";
import { crapsMessage, CrapsView, describeCrapsTable } from "./CrapsMessages";
import { FeltPanel, FeltTableUI } from "./FeltTableUI";
import type { HudHost } from "./HudHost";
import type { FeltShortcut } from "./Shortcuts";

/** The panels of a Craps table. */
export class CrapsUI extends FeltTableUI<CrapsView> {
    protected readonly messageOf = crapsMessage;
    protected readonly describe = describeCrapsTable;

    constructor(hud: HudHost, onCommand: (command: FeltShortcut) => void, onOpenSettings: () => void) {
        super("CrapsUI", hud, onCommand, onOpenSettings);
    }

    protected panelOf({ phase, outcome, bets, shownCents, chip, canAdd, canClear }: CrapsView): FeltPanel {
        const isThrowing = phase === "throwing";
        const betChips = totalChips(bets);
        return {
            betChips,
            shownCents,
            wonCents: Math.max(0, outcome?.netCents ?? 0),
            chip,
            clearLabel: "Clear",
            playLabel: isThrowing ? "Hurry" : "Roll",
            isOpen: !isThrowing,
            canAdd,
            canClear: canClear && phase === "betting",
            // While the dice fly, another press shows how they land.
            canPlay: isThrowing || betChips > 0,
        };
    }
}
