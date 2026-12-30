import type { Button } from "@babylonjs/gui/2D/controls/button";
import type { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Ellipse } from "@babylonjs/gui/2D/controls/ellipse";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { Slider } from "@babylonjs/gui/2D/controls/sliders/slider";
import type { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import type { OnlineConnectionStatus } from "../game/TableSession";
import { announce } from "./Announcer";
import { BaseUI } from "./BaseUI";
import { ButtonBar, createBarButton } from "./ButtonBar";
import { ConnectionNotice } from "./ConnectionNotice";
import { createFloorMapButton, createSettingsButton, fitToScreen, setButtonEnabled } from "./factories/ThemedControls";
import { HeldKey } from "./HeldKey";
import type { HudHost, HudStation } from "./HudHost";
import { MATCH_BAR } from "./MatchBarLayout";
import { StrokeStrip } from "./StrokeStrip";
import type { ArrowWay, BoardControls, MatchCommand, MatchView, PlayerLine, ScreenCover } from "./MatchView";
import { KeyPress, matchShortcut } from "./Shortcuts";
import { addReadoutText, createReadoutFrame, STATUS_STRIP_ROOM_PX, StatusStrip, TableMessage } from "./StatusStrip";
import { Theme } from "./Theme";
import {
    FLOOR_MAP_LEFT_PX,
    floorMapButtonSize,
    FUNDS_PANEL,
    fundsPanelRight,
    settingsButtonSize,
} from "./TopBarLayout";
import { viewportCssSize } from "./ViewportSize";

const ARROW_WAYS: readonly (readonly [ArrowWay, number, number])[] = [
    ["left", -1, 0],
    ["right", 1, 0],
    ["down", 0, -1],
    ["up", 0, 1],
];
const PLAYER_ROW_PX = 58;
const PLAYERS_PADDING_PX = 10;
/** Below the panels at the top, and beside the power bar. */
const GAP_PX = 14;
/** The size of the power bar, and the smallest it may be for a finger, in CSS pixels. */
const POWER_BAR = { widthPx: 54, heightPx: 360, smallestCss: 44, rightPx: 20 };
/** The cue at the side needs a longer way than the power bar, because the speed of the hand counts. */
const STROKE_STRIP = { widthPx: 66, heightPx: 420, smallestCss: { width: 52, height: 260 }, longestShare: 0.5 };
const SPIN_PAD = { sizePx: 150, smallestCss: 92, leftPx: 20, dotShare: 0.18, reach: 0.8 };
/** Beside it, how far the back of the cue is raised. */
const RAISE_BAR = { widthPx: 34, smallestCss: 30, gapPx: 12 };
/** The two lines under it, which name the spin and tell what it does. */
const SPIN_TEXT = { widthInLetters: 15, lineShare: 0.17, smallestCss: 12, gapPx: 6 };
/** The two buttons that change the view. `shape` is their width as a share of their height. */
const VIEW_BUTTONS = { leftPx: 20, belowMapPx: 28, gapPx: 10, heightPx: 46, smallestCss: 36, shape: 3.4 };
/** The slider stands upright with its largest value on top, and pulling a cue back goes down. */
const FULL_SCALE = 100;

/** The panels of a table where a match is played. The board under them says which controls the player has. */
export class MatchUI extends BaseUI implements HudStation {
    private readonly bar: ButtonBar<string>;
    private readonly arrows: ReadonlyMap<ArrowWay, Button>;
    private readonly main: Button;
    private readonly extra: Button;
    private readonly players: Rectangle;
    private playerTexts: readonly { readonly name: TextBlock; readonly score: TextBlock }[] = [];
    private readonly strip: StatusStrip;
    private readonly notice: ConnectionNotice;
    private readonly powerBar: Slider;
    private readonly strokeStrip: StrokeStrip;
    private readonly views: Readonly<Record<"above" | "outside", Button>>;
    private readonly spinPad: Ellipse;
    private readonly spinDot: Ellipse;
    private readonly spinTexts: readonly TextBlock[];
    private readonly raiseBar: Slider;
    private isSpinning = false;
    private isRaising = false;
    private readonly heldKey = new HeldKey();
    private isPulling = false;
    private isStriding = false;
    private view: MatchView | null = null;
    private noticeText: string | null = null;
    private lastNews = "";

    /**
     * @param onCommand Runs a button or its key. It is called only for what the player can do now.
     * @param takesKey Whether the board uses a key itself, such as one that walks.
     */
    constructor(
        private readonly hud: HudHost,
        private readonly onCommand: (command: MatchCommand) => void,
        private readonly takesKey: (press: KeyPress) => boolean,
        onOpenSettings: () => void,
        onPlaySolo?: () => void,
    ) {
        super(hud.root, "MatchUI");
        this.layer.addControl(createSettingsButton(hud.root, onOpenSettings));
        this.layer.addControl(createFloorMapButton(hud.root, FLOOR_MAP_LEFT_PX, () => this.run({ action: "openMap" })));
        this.strip = new StatusStrip(this.layer, "match");
        this.players = this.createPlayersPanel();
        this.powerBar = this.createPowerBar();
        this.strokeStrip = new StrokeStrip((command) => this.run(command));
        fitToScreen(this.strokeStrip.root, hud.root, () => {
            const { widthPx, heightPx, smallestCss, longestShare } = STROKE_STRIP;
            const width = Math.max(widthPx, smallestCss.width * this.guiPerCss);
            const height = Math.max(heightPx, smallestCss.height * this.guiPerCss);
            this.strokeStrip.fit(width, Math.min(height, this.screenHeight * longestShare), POWER_BAR.rightPx);
        });
        this.layer.addControl(this.strokeStrip.root);
        this.views = { above: this.createView("above", 0), outside: this.createView("outside", 1) };
        [this.spinPad, this.spinDot] = this.createSpinPad();
        this.spinTexts = [0, 1].map((line) => this.createSpinText(line));
        this.raiseBar = this.createRaiseBar();

        this.arrows = new Map(ARROW_WAYS.map(([way, right, up]) => [way, this.createArrow(way, right, up)]));
        this.main = createBarButton("mainButton", "", "primary", () => this.run({ action: "main" }));
        this.extra = this.createButton("extraButton", "", "extra");
        const controls: Control[] = [
            ...this.arrows.values(),
            this.main,
            this.extra,
            this.createButton("playersButton", "Players", "players"),
            this.createButton("rulesButton", "Rules", "rules"),
            this.createButton("leaveButton", "Leave", "leave"),
        ];
        this.bar = new ButtonBar(
            hud.root,
            this.layer,
            MATCH_BAR.controls.map((place, index) => ({ ...place, control: controls[index] })),
            MATCH_BAR.firstRow,
        );
        this.notice = new ConnectionNotice(this.layer, onPlaySolo);
        window.addEventListener("keyup", this.letGo);
        window.addEventListener("pointerup", this.letGo);
        window.addEventListener("pointercancel", this.letGo);
        window.addEventListener("blur", this.letGo);
        hud.attach(this);
    }

    private createButton(name: string, label: string, action: "extra" | "players" | "rules" | "leave"): Button {
        return createBarButton(name, label, "secondary", () => this.run({ action }));
    }

    private createArrow(way: ArrowWay, right: number, up: number): Button {
        const button = createBarButton(`${way}Button`, "", "secondary", this.letGo);
        button.onPointerDownObservable.add(() => {
            if (this.view?.controls?.areStrides) {
                this.isStriding = this.run({ action: "walk", right, up });
                return;
            }
            this.heldKey.press((isFast) => this.run({ action: "move", right, up, isFast }));
        });
        return button;
    }

    private readonly letGo = (): void => {
        this.heldKey.letGo();
        if (this.isStriding) {
            this.isStriding = false;
            this.run({ action: "walk", right: 0, up: 0 });
        }
    };

    /** A button at the left, under the one for the floor map, that changes where the player looks from. */
    private createView(from: "above" | "outside", place: number): Button {
        const button = createBarButton(`${from}ViewButton`, "", "secondary", () => this.run({ action: "look", from }));
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        button.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        button.left = `${VIEW_BUTTONS.leftPx}px`;
        button.isVisible = false;
        fitToScreen(button, this.hud.root, () => {
            const height = this.viewButtonHeight;
            button.height = `${height}px`;
            button.width = `${height * VIEW_BUTTONS.shape}px`;
            button.top = `${this.viewButtonTop(place)}px`;
            button.fontSize = height * 0.38;
        });
        this.layer.addControl(button);
        return button;
    }

    private get viewButtonHeight(): number {
        return Math.max(VIEW_BUTTONS.heightPx, VIEW_BUTTONS.smallestCss * this.guiPerCss);
    }

    private viewButtonTop(place: number): number {
        const { width } = viewportCssSize(this.engine);
        const map = floorMapButtonSize(width, this.hud.root.idealWidth, FLOOR_MAP_LEFT_PX);
        return map.height + VIEW_BUTTONS.belowMapPx + place * (this.viewButtonHeight + VIEW_BUTTONS.gapPx);
    }

    /** How far below the middle of the screen the spin pad has to be to keep clear of the buttons above it. */
    private get spinPadDrop(): number {
        return Math.max(0, this.viewButtonTop(2) + this.spinPadSize / 2 - this.screenHeight / 2);
    }

    private createPlayersPanel(): Rectangle {
        const panel = createReadoutFrame("playersPanel");
        panel.width = `${FUNDS_PANEL.widthPx}px`;
        panel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
        panel.top = "15px";
        fitToScreen(panel, this.hud.root, (viewportWidthCss) => {
            const settings = settingsButtonSize(viewportWidthCss, this.hud.root.idealWidth);
            panel.left = `${-fundsPanelRight(settings)}px`;
        });
        this.layer.addControl(panel);
        return panel;
    }

    private createPowerBar(): Slider {
        const bar = new Slider("powerBar");
        bar.isVertical = true;
        bar.minimum = 0;
        bar.maximum = FULL_SCALE;
        bar.value = FULL_SCALE;
        bar.isThumbClamped = true;
        bar.thumbWidth = "22px";
        bar.color = Theme.color.surface;
        bar.background = Theme.color.signOrange;
        bar.borderColor = Theme.color.brass;
        bar.thumbColor = Theme.color.bulbLit;
        bar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
        bar.left = `${-POWER_BAR.rightPx}px`;
        bar.isVisible = false;
        fitToScreen(bar, this.hud.root, () => {
            bar.width = `${this.powerBarWidth}px`;
            bar.height = `${this.powerBarHeight}px`;
        });
        bar.onPointerDownObservable.add(() => {
            this.isPulling = true;
            this.pull(bar.value);
        });
        bar.onValueChangedObservable.add((value) => {
            if (this.isPulling) {
                this.pull(value);
            }
        });
        bar.onPointerUpObservable.add(() => {
            if (this.isPulling) {
                this.isPulling = false;
                this.run({ action: "letGo" });
            }
        });
        this.layer.addControl(bar);
        return bar;
    }

    private pull(value: number): void {
        this.run({ action: "pull", power: 1 - value / FULL_SCALE });
    }

    private createSpinPad(): [Ellipse, Ellipse] {
        const pad = new Ellipse("spinPad");
        pad.background = Theme.color.text;
        pad.color = Theme.color.brass;
        pad.thickness = 4;
        pad.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        pad.left = `${SPIN_PAD.leftPx}px`;
        pad.isPointerBlocker = true;
        pad.isVisible = false;
        for (const [width, height] of [
            ["70%", "2px"],
            ["2px", "70%"],
        ]) {
            const line = new Rectangle("spinCross");
            line.width = width;
            line.height = height;
            line.background = Theme.color.signChrome;
            line.thickness = 0;
            line.isHitTestVisible = false;
            pad.addControl(line);
        }
        const dot = new Ellipse("spinDot");
        dot.background = Theme.color.signRed;
        dot.thickness = 0;
        dot.isHitTestVisible = false;
        pad.addControl(dot);
        fitToScreen(pad, this.hud.root, () => {
            const size = this.spinPadSize;
            pad.width = pad.height = `${size}px`;
            pad.top = `${this.spinPadDrop}px`;
            dot.width = dot.height = `${size * SPIN_PAD.dotShare}px`;
            const spin = this.view?.controls?.spin;
            const reach = size * (0.5 - SPIN_PAD.dotShare / 2) * SPIN_PAD.reach;
            dot.left = `${(spin?.right ?? 0) * reach}px`;
            dot.top = `${-(spin?.up ?? 0) * reach}px`;
        });
        const strikeAt = (point: Vector2): void => {
            const { x, y } = pad.getLocalCoordinates(point);
            const share = (at: number, size: number): number =>
                Math.max(-1, Math.min(1, ((at / size) * 2 - 1) / SPIN_PAD.reach));
            this.run({ action: "spin", right: share(x, pad.widthInPixels), up: -share(y, pad.heightInPixels) });
        };
        pad.onPointerDownObservable.add((point) => {
            this.isSpinning = true;
            strikeAt(point);
        });
        pad.onPointerMoveObservable.add((point) => {
            if (this.isSpinning) {
                strikeAt(point);
            }
        });
        pad.onPointerUpObservable.add(() => (this.isSpinning = false));
        this.layer.addControl(pad);
        return [pad, dot];
    }

    private createRaiseBar(): Slider {
        const bar = new Slider("raiseBar");
        bar.isVertical = true;
        bar.minimum = 0;
        bar.maximum = 1;
        bar.value = 0;
        bar.isThumbClamped = true;
        bar.color = Theme.color.signOrange;
        bar.background = Theme.color.surface;
        bar.borderColor = Theme.color.brass;
        bar.thumbColor = Theme.color.text;
        bar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        bar.isVisible = false;
        fitToScreen(bar, this.hud.root, () => {
            const width = Math.max(RAISE_BAR.widthPx, RAISE_BAR.smallestCss * this.guiPerCss);
            bar.width = `${width}px`;
            bar.thumbWidth = `${width * 0.55}px`;
            bar.height = `${this.spinPadSize}px`;
            bar.left = `${SPIN_PAD.leftPx + this.spinPadSize + RAISE_BAR.gapPx}px`;
            bar.top = `${this.spinPadDrop}px`;
        });
        bar.onPointerDownObservable.add(() => {
            this.isRaising = true;
            this.run({ action: "raise", share: bar.value });
        });
        bar.onValueChangedObservable.add((share) => {
            if (this.isRaising) {
                this.run({ action: "raise", share });
            }
        });
        bar.onPointerUpObservable.add(() => {
            this.isRaising = false;
            this.update();
        });
        this.layer.addControl(bar);
        return bar;
    }

    private createSpinText(line: number): TextBlock {
        const text = addReadoutText(this.layer, `spinText${line}`, 18);
        text.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        text.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
        text.left = `${SPIN_PAD.leftPx}px`;
        text.color = line === 0 ? Theme.color.bulbLit : Theme.color.text;
        // It lies on the picture of the table, which can be light or dark.
        text.outlineColor = Theme.color.page;
        text.outlineWidth = 4;
        text.isHitTestVisible = false;
        text.isVisible = false;
        fitToScreen(text, this.hud.root, () => {
            const size = this.spinPadSize;
            const font =
                Math.max(size * SPIN_TEXT.lineShare, SPIN_TEXT.smallestCss * this.guiPerCss) * (1 - line * 0.2);
            text.fontSize = font;
            text.width = `${font * SPIN_TEXT.widthInLetters}px`;
            text.height = `${font * 1.4}px`;
            text.top = `${this.spinPadDrop + size / 2 + SPIN_TEXT.gapPx + font * (0.8 + line * 1.55)}px`;
        });
        return text;
    }

    private get guiPerCss(): number {
        return this.hud.root.idealWidth / viewportCssSize(this.engine).width;
    }

    private get screenHeight(): number {
        return viewportCssSize(this.engine).height * this.guiPerCss;
    }

    private get powerBarWidth(): number {
        return Math.max(POWER_BAR.widthPx, POWER_BAR.smallestCss * this.guiPerCss);
    }

    private get powerBarHeight(): number {
        return Math.min(POWER_BAR.heightPx, this.screenHeight * 0.5);
    }

    private get spinPadSize(): number {
        return Math.max(SPIN_PAD.sizePx, SPIN_PAD.smallestCss * this.guiPerCss);
    }

    /** What the panels leave of the screen is for the board. */
    public get cover(): ScreenCover {
        const { outside } = this.views;
        // Held upright, a screen has no room beside the board for the buttons at the left.
        const isUpright = this.screenHeight > this.hud.root.idealWidth;
        const views = outside.isVisible && isUpright ? outside.topInPixels + outside.heightInPixels : 0;
        const top = Math.max(STATUS_STRIP_ROOM_PX, views) + GAP_PX;
        const right = POWER_BAR.rightPx + this.powerBarWidth + GAP_PX;
        return {
            top: Math.min(0.3, top / this.screenHeight),
            bottom: this.bar.coveredShare,
            right: this.view?.hasPowerBar ? Math.min(0.2, right / this.hud.root.idealWidth) : 0,
        };
    }

    private canRun({ action }: MatchCommand): boolean {
        if (this.view === null) {
            return false;
        }
        const { controls, main } = this.view;
        switch (action) {
            case "main":
                return main.canPress;
            case "players":
            case "rules":
            case "leave":
            case "openMap":
                return true;
            case "extra":
                return controls?.extra != null;
            case "lean":
            case "look":
                return controls?.view !== undefined;
            case "grip":
            case "stroke":
            case "ungrip":
                return controls?.stroke != null;
            default:
                return controls !== null;
        }
    }

    private run(command: MatchCommand): boolean {
        const canRun = this.canRun(command);
        if (canRun) {
            this.onCommand(command);
        }
        return canRun;
    }

    public handleKey(press: KeyPress): boolean {
        if (this.takesKey(press)) {
            return true;
        }
        const command = matchShortcut(press);
        if (command === null || !this.canRun(command)) {
            return false;
        }
        if (command.action === "move") {
            const { isFast, ...way } = command;
            this.heldKey.press((isLong) => this.run({ ...way, isFast: isFast || isLong }));
        } else {
            this.onCommand(command);
        }
        return true;
    }

    /** Lets time pass for a key or a button that is held. */
    public hold(seconds: number): void {
        this.heldKey.update(seconds);
    }

    public getTableMessage(): TableMessage | null {
        return this.noticeText === null ? (this.view?.message ?? null) : { text: this.noticeText, tone: "neutral" };
    }

    public applyUIScale(): void {
        // The shared root is already scaled, and everything here is laid out from it.
    }

    public show(view: MatchView): void {
        this.view = view;
        if (view.news !== this.lastNews) {
            this.lastNews = view.news;
            announce(view.news);
        }
        this.update();
    }

    public update(): void {
        const { view } = this;
        if (view === null) {
            return;
        }
        const { controls, main, players, connection } = view;
        this.showPlayers(players);
        this.showControls(controls);
        setLabel(this.main, main.label);
        setButtonEnabled(this.main, main.canPress);
        this.showNotice(connection ?? "connected");
        this.strip.show(this.noticeText === null ? view.message : null);
        this.hud.update();
    }

    private showControls(controls: BoardControls | null): void {
        for (const [way, button] of this.arrows) {
            // They keep the signs that they had, so that the bar does not flicker between two turns.
            if (controls !== null) {
                setLabel(button, controls.arrows[way]);
            }
            setButtonEnabled(button, controls !== null);
        }
        this.extra.isVisible = controls?.extra != null;
        setLabel(this.extra, controls?.extra ?? "");
        const power = controls?.power ?? null;
        this.powerBar.isVisible = power !== null;
        if (power !== null && !this.isPulling) {
            this.powerBar.value = FULL_SCALE * (1 - power);
        }
        if (power === null) {
            this.isPulling = false;
        }
        this.strokeStrip.show(controls?.stroke ?? null);
        const view = controls?.view;
        this.views.above.isVisible = this.views.outside.isVisible = view !== undefined;
        const [change, back] = view?.names ?? ["From Above", "At the Table"];
        setLabel(this.views.above, view?.isAbove ? back : change);
        setLabel(this.views.outside, view?.isOutside ? "My Own Eyes" : "From Behind");
        const spin = controls?.spin ?? null;
        this.spinPad.isVisible = spin !== null;
        this.isSpinning &&= spin !== null;
        this.spinTexts.forEach((text, line) => {
            text.isVisible = spin !== null;
            text.text = spin?.texts[line] ?? "";
        });
        this.raiseBar.isVisible = spin !== null;
        this.isRaising &&= spin !== null;
        if (spin !== null && !this.isRaising) {
            this.raiseBar.value = spin.raise;
        }
        this.spinPad.markAsDirty();
        this.spinDot.markAsDirty();
    }

    private showPlayers(players: readonly PlayerLine[]): void {
        if (players.length !== this.playerTexts.length) {
            this.players.clearControls();
            const rows = Math.ceil(players.length / 2);
            this.players.height = `${rows * PLAYER_ROW_PX + PLAYERS_PADDING_PX}px`;
            this.playerTexts = players.map((_, index) => {
                const place = (text: TextBlock, line: number): TextBlock => {
                    text.width = "48%";
                    text.height = "26px";
                    text.left = index % 2 === 0 ? "-25%" : "25%";
                    text.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
                    text.top = `${PLAYERS_PADDING_PX / 2 + Math.floor(index / 2) * PLAYER_ROW_PX + line}px`;
                    return text;
                };
                return {
                    name: place(addReadoutText(this.players, `playerName${index}`, 17), 2),
                    score: place(addReadoutText(this.players, `playerScore${index}`, 19), 28),
                };
            });
        }
        this.players.isVisible = players.length > 0;
        players.forEach(({ name, score, isOnTurn }, index) => {
            const texts = this.playerTexts[index];
            texts.name.text = isOnTurn ? `▸ ${name}` : name;
            texts.name.color = isOnTurn ? Theme.color.bulbLit : Theme.color.textMuted;
            texts.score.text = score;
            texts.score.fontSize = score.length > 11 ? 15 : 19;
        });
    }

    private showNotice(connection: OnlineConnectionStatus): void {
        const text = this.notice.show(connection, null);
        if (text !== null && text !== this.noticeText) {
            announce(text);
        }
        this.noticeText = text;
    }

    public override dispose(): void {
        window.removeEventListener("keyup", this.letGo);
        window.removeEventListener("pointerup", this.letGo);
        window.removeEventListener("pointercancel", this.letGo);
        window.removeEventListener("blur", this.letGo);
        this.hud.detach();
        super.dispose();
    }
}

function setLabel(button: Button, label: string): void {
    if (button.textBlock) {
        button.textBlock.text = label;
    }
}
