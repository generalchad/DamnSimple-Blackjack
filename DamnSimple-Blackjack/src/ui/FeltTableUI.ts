import type { Button } from "@babylonjs/gui/2D/controls/button";
import type { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import type { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { centsToChips, formatChips } from "../core/Money";
import type { OnlineConnectionStatus } from "../game/TableSession";
import { announce } from "./Announcer";
import { BaseUI } from "./BaseUI";
import { BET_CHIPS } from "./BetChips";
import { ButtonBar, createBarButton } from "./ButtonBar";
import { ConnectionNotice } from "./ConnectionNotice";
import { FELT_BAR } from "./FeltBarLayout";
import { createChip, setChipDimmed } from "./factories/ChipControl";
import { createFundsPanel, NO_VALUE, showAmount } from "./factories/Readouts";
import {
    createFloorMapButton,
    createSettingsButton,
    createTableViewButton,
    setButtonEnabled,
    TableViewSwitch,
} from "./factories/ThemedControls";
import type { HudHost, HudStation } from "./HudHost";
import { FeltShortcut, feltShortcut, isTableViewKey, KeyPress } from "./Shortcuts";
import { addReadoutText, createReadoutFrame, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";
import { FLOOR_MAP_LEFT_PX } from "./TopBarLayout";

const CHOSEN_RING_PX = 5;

/** What the panels show, and which buttons and keys work. */
export interface FeltPanel {
    readonly betChips: number;
    /** Null until the server says what the player has. */
    readonly shownCents: number | null;
    /** What the player is better off by after the last round, or 0. */
    readonly wonCents: number;
    /** The value of the chip that a tap puts down. */
    readonly chip: number;
    readonly clearLabel: string;
    readonly playLabel: string;
    /** Whether the spots take presses. */
    readonly isOpen: boolean;
    /** Whether the chosen spot takes the chosen chip. */
    readonly canAdd: boolean;
    readonly canClear: boolean;
    readonly canPlay: boolean;
    /** Whether the round is playing, so that a press on the play button shows at once how it ends. */
    readonly canHurry: boolean;
    /** How the connection to an online table is. Left out for a table in the page. */
    readonly connection?: OnlineConnectionStatus | undefined;
}

/**
 * The panels of a table with betting spots on its felt: chips to pick, the bets and the button that plays the round
 * below the felt, and the player's funds above. Each game says what its view of the table means.
 */
export abstract class FeltTableUI<View> extends BaseUI implements HudStation {
    private readonly bar: ButtonBar<string>;
    private readonly chips: readonly Rectangle[];
    private readonly clear: Button;
    private readonly play: Button;
    private readonly betText: TextBlock;
    private readonly fundsText: TextBlock;
    private readonly winText: TextBlock;
    private view: View | null = null;
    private readonly notice: ConnectionNotice;
    /** What is wrong with the connection, if anything. */
    private noticeText: string | null = null;
    private currencySign = "$";
    private changeView: (() => void) | null = null;

    /**
     * @param name What the layer is called.
     * @param onCommand Runs a button or its key. It is called only for what the player can do now.
     * @param onPlaySolo Swaps an online table that cannot be reached for one in the page.
     * @param view Lets the player see the table from above. Left out where that is the only view.
     */
    constructor(
        name: string,
        private readonly hud: HudHost,
        private readonly onCommand: (command: FeltShortcut) => void,
        onOpenSettings: () => void,
        onPlaySolo?: () => void,
        view?: TableViewSwitch,
    ) {
        super(hud.root, name);
        this.layer.addControl(createSettingsButton(hud.root, onOpenSettings));
        this.layer.addControl(createFloorMapButton(hud.root, FLOOR_MAP_LEFT_PX, () => this.run({ action: "openMap" })));
        if (view !== undefined) {
            const { button, press } = createTableViewButton(hud.root, FLOOR_MAP_LEFT_PX, view);
            this.changeView = press;
            this.layer.addControl(button);
        }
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
        this.clear = this.createButton("clearButton", "", "clear");
        this.play = createBarButton("playButton", "", "primary", () => this.run({ action: "play" }));
        const controls = [
            ...this.chips,
            bet,
            this.clear,
            this.play,
            this.createButton("rulesButton", "Rules", "rules"),
            this.createButton("leaveButton", "Leave", "leave"),
        ];
        this.bar = new ButtonBar(
            hud.root,
            this.layer,
            FELT_BAR.controls.map((place, index) => ({ ...place, control: controls[index] })),
            FELT_BAR.firstRow,
        );
        this.notice = new ConnectionNotice(this.layer, onPlaySolo);
        hud.attach(this);
    }

    private createButton(name: string, label: string, action: "clear" | "rules" | "leave"): Button {
        return createBarButton(name, label, "secondary", () => this.run({ action }));
    }

    /** How much of the screen's height the buttons cover, from the bottom. */
    public get coveredShare(): number {
        return this.bar.coveredShare;
    }

    protected abstract panelOf(view: View): FeltPanel;
    protected abstract messageOf(view: View, currencySign: string): TableMessage;
    /** What a screen reader says after a change, or null when there is nothing to say. */
    protected abstract describe(view: View, previous: View | null, currencySign: string): string | null;

    private run(command: FeltShortcut): boolean {
        const canRun = this.view !== null && canRunNow(this.panelOf(this.view), command.action);
        if (canRun) {
            this.onCommand(command);
        }
        return canRun;
    }

    public handleKey(press: KeyPress): boolean {
        if (this.changeView !== null && isTableViewKey(press)) {
            this.changeView();
            return true;
        }
        const command = feltShortcut(press);
        if (command?.action === "add" && this.view !== null && this.panelOf(this.view).canHurry) {
            // While the round plays, the key that bets hurries it.
            return this.run({ action: "play" });
        }
        return command !== null && this.run(command);
    }

    /** What the sign on the felt says now. */
    public get message(): TableMessage | null {
        return this.view && this.messageOf(this.view, this.currencySign);
    }

    public getTableMessage(): TableMessage | null {
        return this.noticeText === null ? this.message : { text: this.noticeText, tone: "neutral" };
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
            announce(this.describe(this.view, null, sign) ?? "");
        }
    }

    public show(view: View): void {
        const news = this.describe(view, this.view, this.currencySign);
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
        const panel = this.panelOf(view);
        this.betText.text = `Bet ${formatChips(panel.betChips, this.currencySign)}`;
        if (panel.shownCents === null) {
            this.fundsText.text = NO_VALUE;
        } else {
            showAmount(this.fundsText, centsToChips(panel.shownCents), this.currencySign);
        }
        showAmount(this.winText, centsToChips(panel.wonCents), this.currencySign);
        this.winText.color = panel.wonCents > 0 ? Theme.color.bulbLit : Theme.color.text;
        this.chips.forEach((chip, index) => {
            chip.thickness = BET_CHIPS[index].value === panel.chip ? CHOSEN_RING_PX : 0;
            setChipDimmed(chip, panel.isOpen && !panel.canAdd);
        });
        setLabel(this.clear, panel.clearLabel);
        setLabel(this.play, panel.playLabel);
        setButtonEnabled(this.clear, panel.canClear);
        setButtonEnabled(this.play, panel.canPlay);
        this.showNotice(panel.connection ?? "connected");
        this.hud.update();
    }

    private showNotice(connection: OnlineConnectionStatus): void {
        const text = this.notice.show(connection, null);
        if (text !== null && text !== this.noticeText) {
            announce(text);
        }
        this.noticeText = text;
    }

    public override dispose(): void {
        this.hud.detach();
        super.dispose();
    }
}

function canRunNow({ isOpen, canClear, canPlay }: FeltPanel, action: FeltShortcut["action"]): boolean {
    switch (action) {
        case "play":
            return canPlay;
        case "clear":
            return canClear;
        case "add":
        case "remove":
        case "move":
            return isOpen;
        default:
            return true;
    }
}

function setLabel(button: Button, label: string): void {
    if (button.textBlock) {
        button.textBlock.text = label;
    }
}
