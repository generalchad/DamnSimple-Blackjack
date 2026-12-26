import type { Button } from "@babylonjs/gui/2D/controls/button";
import type { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import type { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { centsToChips, formatChips } from "../core/Money";
import { totalChips } from "../games/baccarat/rules/BaccaratBets";
import { announce } from "./Announcer";
import { baccaratMessage, BaccaratPhase, BaccaratView, describeBaccarat } from "./BaccaratMessages";
import { BaseUI } from "./BaseUI";
import { BET_CHIPS } from "./BetChips";
import { ButtonBar, createBarButton } from "./ButtonBar";
import { createChip, setChipDimmed } from "./factories/ChipControl";
import { createFundsPanel, showAmount } from "./factories/Readouts";
import { createFloorMapButton, createSettingsButton, setButtonEnabled } from "./factories/ThemedControls";
import type { HudHost, HudStation } from "./HudHost";
import { BaccaratShortcut, baccaratShortcut, KeyPress } from "./Shortcuts";
import { addReadoutText, createReadoutFrame, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";
import { FLOOR_MAP_LEFT_PX } from "./TopBarLayout";

const CHOSEN_RING_PX = 5;

const DEAL_LABELS: Readonly<Record<BaccaratPhase, string>> = {
    betting: "Deal",
    dealing: "Hurry",
    result: "Deal Again",
};

/** The panels of a Baccarat table: chips to pick, the bets and Deal below the felt, and the player's funds above. */
export class BaccaratUI extends BaseUI implements HudStation {
    private readonly bar: ButtonBar<string>;
    private readonly chips: readonly Rectangle[];
    private readonly clear: Button;
    private readonly deal: Button;
    private readonly betText: TextBlock;
    private readonly fundsText: TextBlock;
    private readonly winText: TextBlock;
    private view: BaccaratView | null = null;
    private currencySign = "$";

    /** @param onCommand Runs a button or its key. It is called only for what the player can do now. */
    constructor(
        private readonly hud: HudHost,
        private readonly onCommand: (command: BaccaratShortcut) => void,
        onOpenSettings: () => void,
    ) {
        super(hud.root, "BaccaratUI");
        this.layer.addControl(createSettingsButton(hud.root, onOpenSettings));
        this.layer.addControl(createFloorMapButton(hud.root, FLOOR_MAP_LEFT_PX, () => this.run({ action: "openMap" })));
        const { funds, second } = createFundsPanel(hud.root, this.layer, "win", "WIN");
        this.fundsText = funds;
        this.winText = second;

        const bet = createReadoutFrame("betReadout");
        this.betText = addReadoutText(bet, "betText", 24);
        this.chips = BET_CHIPS.map((denomination, chip) => {
            const pick = (): void => void this.run({ action: "pickChip", chip });
            const control = createChip(denomination, 72, { onAdd: pick, onRemove: pick });
            control.color = Theme.color.bulbLit;
            return control;
        });
        this.clear = this.createButton("clearButton", "Clear", "clear");
        this.deal = createBarButton("dealButton", "Deal", "primary", () => this.run({ action: "deal" }));
        this.bar = new ButtonBar(
            hud.root,
            this.layer,
            [
                ...this.chips.map((control, index) => ({ id: `chip${index}`, width: 1, control })),
                { id: "bet", width: 2.1, control: bet },
                { id: "clear", width: 2.2, control: this.clear },
                { id: "deal", width: 2.4, control: this.deal },
                { id: "rules", width: 1.5, control: this.createButton("baccaratRulesButton", "Rules", "rules") },
                { id: "leave", width: 1.5, control: this.createButton("leaveButton", "Leave", "leave") },
            ],
            this.chips.length + 1,
        );
        hud.attach(this);
    }

    private createButton(name: string, label: string, action: "clear" | "rules" | "leave"): Button {
        return createBarButton(name, label, "secondary", () => this.run({ action }));
    }

    /** How much of the screen's height the buttons cover, from the bottom. */
    public get coveredShare(): number {
        return this.bar.coveredShare;
    }

    private run(command: BaccaratShortcut): boolean {
        const canRun = this.view !== null && this.canRun(this.view, command.action);
        if (canRun) {
            this.onCommand(command);
        }
        return canRun;
    }

    private canRun(view: BaccaratView, action: BaccaratShortcut["action"]): boolean {
        switch (action) {
            case "deal":
                // While the cards come out, another press hurries them.
                return view.phase === "dealing" || view.canDeal;
            case "clear":
                return canClear(view);
            case "add":
            case "remove":
            case "move":
                return view.phase !== "dealing";
            default:
                return true;
        }
    }

    public handleKey(press: KeyPress): boolean {
        const command = baccaratShortcut(press);
        if (command?.action === "add" && this.view?.phase === "dealing") {
            return this.run({ action: "deal" });
        }
        return command !== null && this.run(command);
    }

    /** What the sign on the felt says now. */
    public get message(): TableMessage | null {
        return this.view && baccaratMessage(this.view, this.currencySign);
    }

    public getTableMessage(): TableMessage | null {
        return this.message;
    }

    public applyUIScale(): void {
        // The shared root is already scaled, and the bar is laid out from it.
    }

    public setCurrencySign(sign: string): void {
        if (sign === this.currencySign) {
            return;
        }
        this.currencySign = sign;
        this.draw();
        if (this.view !== null) {
            // The amounts a screen reader last heard were in the old currency.
            announce(describeBaccarat(this.view, null, sign) ?? "");
        }
    }

    public show(view: BaccaratView): void {
        const news = describeBaccarat(view, this.view, this.currencySign);
        this.view = view;
        this.draw();
        if (news !== null) {
            announce(news);
        }
    }

    public update(): void {
        this.draw();
    }

    private draw(): void {
        const { view } = this;
        if (view === null) {
            return;
        }
        const { phase, outcome } = view;
        this.betText.text = `Bet ${formatChips(totalChips(view.bets), this.currencySign)}`;
        showAmount(this.fundsText, centsToChips(view.shownCents), this.currencySign);
        const winCents = Math.max(0, outcome?.netCents ?? 0);
        showAmount(this.winText, centsToChips(winCents), this.currencySign);
        this.winText.color = winCents > 0 ? Theme.color.bulbLit : Theme.color.text;
        this.chips.forEach((chip, index) => {
            chip.thickness = BET_CHIPS[index].value === view.chip ? CHOSEN_RING_PX : 0;
            setChipDimmed(chip, phase === "betting" && !view.canAdd);
        });
        setLabel(this.clear, phase === "result" ? "New Bets" : "Clear");
        setLabel(this.deal, DEAL_LABELS[phase]);
        setButtonEnabled(this.clear, canClear(view));
        setButtonEnabled(this.deal, phase === "dealing" || view.canDeal);
        this.hud.update();
    }

    public override dispose(): void {
        this.hud.detach();
        super.dispose();
    }
}

function canClear({ phase, bets }: BaccaratView): boolean {
    return phase === "result" || (phase === "betting" && totalChips(bets) > 0);
}

function setLabel(button: Button, label: string): void {
    if (button.textBlock) {
        button.textBlock.text = label;
    }
}
