import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { centsToChips, formatChips } from "../core/Money";
import { announce } from "./Announcer";
import { BaseUI } from "./BaseUI";
import { createFundsPanel, showAmount } from "./factories/Readouts";
import {
    ButtonVariant,
    createFloorMapButton,
    createSettingsButton,
    createThemedButton,
    fitToScreen,
    setButtonEnabled,
} from "./factories/ThemedControls";
import { HudHost, HudStation } from "./HudHost";
import { KeyPress, SlotShortcut, slotShortcut } from "./Shortcuts";
import { layoutSlotBar, SlotControlId } from "./SlotBarLayout";
import { describeSlot, slotMessage, SlotView } from "./SlotMessages";
import { addReadoutText, createReadoutFrame, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";
import { viewportCssSize } from "./ViewportSize";

const FLOOR_MAP_LEFT_PX = 20;

/** The panels of a slot machine: stake, Spin, Rules and Leave below it, and the player's funds above. */
export class SlotUI extends BaseUI implements HudStation {
    private readonly controls: Readonly<Record<SlotControlId, Control>>;
    private readonly stakeText: TextBlock;
    private readonly fundsText: TextBlock;
    private readonly winText: TextBlock;
    private view: SlotView | null = null;
    private currencySign = "$";

    /** @param onCommand Runs a button or its key. It is called only for what the player can do now. */
    constructor(
        private readonly hud: HudHost,
        private readonly onCommand: (command: SlotShortcut) => void,
        onOpenSettings: () => void,
    ) {
        super(hud.root, "SlotUI");
        this.layer.addControl(createSettingsButton(hud.root, onOpenSettings));
        this.layer.addControl(createFloorMapButton(hud.root, FLOOR_MAP_LEFT_PX, () => this.run("openMap")));
        const { funds, second } = createFundsPanel(hud.root, this.layer, "win", "WIN");
        this.fundsText = funds;
        this.winText = second;

        const stake = createReadoutFrame("stakeReadout");
        this.stakeText = addReadoutText(stake, "stakeText", 24);
        this.controls = {
            lowerStake: this.createButton("lowerStakeButton", "−", "secondary", "lowerStake"),
            stake,
            raiseStake: this.createButton("raiseStakeButton", "+", "secondary", "raiseStake"),
            spin: this.createButton("spinButton", "Spin", "primary", "spin"),
            rules: this.createButton("slotRulesButton", "Rules", "secondary", "rules"),
            leave: this.createButton("leaveButton", "Leave", "secondary", "leave"),
        };
        for (const control of Object.values(this.controls)) {
            control.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            control.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
            this.layer.addControl(control);
        }
        fitToScreen(this.controls.spin, hud.root, () => this.placeControls());
        hud.attach(this);
    }

    private createButton(name: string, label: string, variant: ButtonVariant, command: SlotShortcut): Button {
        const button = createThemedButton(name, label, variant, "100px");
        if (variant === "secondary") {
            // The cabinet is behind it, so nothing may show through.
            button.background = Theme.color.surface;
            button.disabledColor = Theme.color.surface;
        }
        button.onPointerUpObservable.add(() => this.run(command));
        return button;
    }

    private placeControls(): void {
        const { height, fontSize, places } = this.barLayout();
        for (const { id, centre, width, bottom } of places) {
            const control = this.controls[id];
            control.width = `${width}px`;
            control.height = `${height}px`;
            control.left = `${centre}px`;
            control.top = `${-bottom}px`;
            control.fontSize = fontSize;
            (control as Rectangle).cornerRadius = height / 2;
        }
        this.stakeText.fontSize = fontSize;
    }

    private barLayout() {
        return layoutSlotBar(viewportCssSize(this.engine), this.guiRoot.idealWidth);
    }

    /** How much of the screen's height the buttons cover, from the bottom. */
    public get coveredShare(): number {
        return this.barLayout().coveredShare;
    }

    private run(command: SlotShortcut): boolean {
        const { view } = this;
        const canRun =
            view !== null &&
            {
                // Another press stops the reels early.
                spin: view.isSpinning || view.canSpin,
                raiseStake: view.canRaise,
                lowerStake: view.canLower,
                rules: true,
                leave: true,
                openMap: true,
            }[command];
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
        const { spin, raiseStake, lowerStake } = this.controls as Record<SlotControlId, Button>;
        if (spin.textBlock) {
            spin.textBlock.text = view.isSpinning ? "Stop" : "Spin";
        }
        setButtonEnabled(spin, view.isSpinning || view.canSpin);
        setButtonEnabled(raiseStake, view.canRaise);
        setButtonEnabled(lowerStake, view.canLower);
        this.hud.update();
    }

    public override dispose(): void {
        this.hud.detach();
        super.dispose();
    }
}
