import type { Button } from "@babylonjs/gui/2D/controls/button";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { centsToChips, formatChips } from "../core/Money";
import { announce } from "./Announcer";
import { BaseUI } from "./BaseUI";
import { ButtonBar, createBarButton } from "./ButtonBar";
import { createFundsPanel, showAmount } from "./factories/Readouts";
import { createFloorMapButton, createSettingsButton, setButtonEnabled } from "./factories/ThemedControls";
import { HudHost, HudStation } from "./HudHost";
import { KeyPress, SlotCommand, slotShortcut } from "./Shortcuts";
import { describeSlot, hasFreeSpinLeft, slotMessage, SlotView } from "./SlotMessages";
import { addReadoutText, createReadoutFrame, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";
import { FLOOR_MAP_LEFT_PX } from "./TopBarLayout";

/** The panels of a slot machine. The chips to bet with are buttons on the machine itself. */
export class SlotUI extends BaseUI implements HudStation {
    private readonly bar: ButtonBar<string>;
    private readonly clear: Button;
    private readonly spin: Button;
    private readonly stakeText: TextBlock;
    private readonly fundsText: TextBlock;
    private readonly winText: TextBlock;
    private view: SlotView | null = null;
    private currencySign = "$";

    /** @param onCommand Runs a button or its key. It is called only for what the player can do now. */
    constructor(
        private readonly hud: HudHost,
        private readonly onCommand: (command: SlotCommand) => void,
        onOpenSettings: () => void,
    ) {
        super(hud.root, "SlotUI");
        this.layer.addControl(createSettingsButton(hud.root, onOpenSettings));
        this.layer.addControl(createFloorMapButton(hud.root, FLOOR_MAP_LEFT_PX, () => this.run({ action: "openMap" })));
        const { funds, second } = createFundsPanel(hud.root, this.layer, "win", "WIN");
        this.fundsText = funds;
        this.winText = second;

        const stake = createReadoutFrame("stakeReadout");
        this.stakeText = addReadoutText(stake, "stakeText", 24);
        this.clear = this.createButton("clearStakeButton", "Clear", "clear");
        this.spin = createBarButton("spinButton", "Spin", "primary", () => this.run({ action: "spin" }));
        this.bar = new ButtonBar(
            hud.root,
            this.layer,
            [
                { id: "clear", width: 1.8, control: this.clear },
                { id: "stake", width: 2.7, control: stake },
                { id: "spin", width: 3, control: this.spin },
                { id: "rules", width: 1.8, control: this.createButton("slotRulesButton", "Rules", "rules") },
                { id: "leave", width: 1.8, control: this.createButton("leaveButton", "Leave", "leave") },
            ],
            4,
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

    private run(command: SlotCommand): boolean {
        const { view } = this;
        const canRun =
            view !== null &&
            {
                // Another press stops the reels early.
                spin: view.isSpinning || view.canSpin,
                change: canChangeStake(view),
                clear: canClear(view),
                rules: true,
                leave: true,
                openMap: true,
            }[command.action];
        if (canRun) {
            this.onCommand(command);
        }
        return canRun;
    }

    public handleKey(press: KeyPress): boolean {
        const command = slotShortcut(press);
        return command !== null && this.run(command);
    }

    /** What the machine says now. */
    public get message(): TableMessage | null {
        return this.view && slotMessage(this.view, this.currencySign);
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
            announce(describeSlot(this.view, null, sign) ?? "");
        }
    }

    public show(view: SlotView): void {
        const news = describeSlot(view, this.view, this.currencySign);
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
        this.stakeText.text = `Stake ${formatChips(view.stakeChips, this.currencySign)}`;
        showAmount(this.fundsText, centsToChips(view.shownCents), this.currencySign);
        const winCents = view.isSpinning ? 0 : (view.lastSpin?.payoutCents ?? 0);
        showAmount(this.winText, centsToChips(winCents), this.currencySign);
        this.winText.color = winCents > 0 ? Theme.color.bulbLit : Theme.color.text;
        const { spin, clear } = this;
        if (spin.textBlock) {
            spin.textBlock.text = view.isSpinning ? "Stop" : "Spin";
        }
        setButtonEnabled(spin, view.isSpinning || view.canSpin);
        setButtonEnabled(clear, canClear(view));
        this.hud.update();
    }

    public override dispose(): void {
        this.hud.detach();
        super.dispose();
    }
}

function canChangeStake(view: SlotView): boolean {
    return !view.isSpinning && !hasFreeSpinLeft(view);
}

function canClear(view: SlotView): boolean {
    return canChangeStake(view) && view.stakeChips > 0;
}
