import { totalChips } from "../core/SharedBets";
import { crapsMessage, CrapsView, describeCrapsTable } from "./CrapsMessages";
import { FeltPanel, FeltTableUI } from "./FeltTableUI";
import type { TableViewSwitch } from "./factories/ThemedControls";
import type { HudHost } from "./HudHost";
import type { FeltShortcut } from "./Shortcuts";
import { amReady } from "./TableCompany";

/** The panels of a Craps table. */
export class CrapsUI extends FeltTableUI<CrapsView> {
    protected readonly messageOf = crapsMessage;
    protected readonly describe = describeCrapsTable;

    constructor(
        hud: HudHost,
        onCommand: (command: FeltShortcut) => void,
        onOpenSettings: () => void,
        view: TableViewSwitch,
        onPlaySolo?: () => void,
    ) {
        super("CrapsUI", hud, onCommand, onOpenSettings, onPlaySolo, view);
    }

    protected panelOf(view: CrapsView): FeltPanel {
        const { phase, outcome, bets, shownCents, chip, canAdd, canClear, connection } = view;
        return {
            betChips: totalChips(bets),
            shownCents,
            wonCents: Math.max(0, outcome?.netCents ?? 0),
            chip,
            clearLabel: "Clear",
            isOpen: phase === "betting" || phase === "holding",
            canAdd,
            canClear: canClear && phase === "betting",
            canHurry: phase === "throwing",
            connection,
            ...playButtonOf(view),
        };
    }
}

function playButtonOf(view: CrapsView): Pick<FeltPanel, "playLabel" | "canPlay"> {
    const { phase, company, canThrow, canCallRunner } = view;
    if (phase === "throwing") {
        // While the dice fly, another press shows how they land.
        return { playLabel: "Hurry", canPlay: true };
    }
    if (canCallRunner) {
        return { playLabel: "Get Chips", canPlay: true };
    }
    if (company === null || canThrow || phase !== "betting") {
        return { playLabel: "Roll", canPlay: canThrow && phase !== "released" };
    }
    return { playLabel: "Ready", canPlay: !amReady(company) };
}
