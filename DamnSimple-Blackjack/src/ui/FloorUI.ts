import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import type { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { PLAY_MONEY_NOTICE } from "../Constants";
import { createStationSign } from "./factories/StationSign";
import {
    createFloorMapButton,
    createSettingsButton,
    createThemedButton,
    fitToScreen,
    placeUnderFloorMap,
} from "./factories/ThemedControls";
import type { Prompt } from "./KeyPrompts";
import { playMoneyNoticeSize } from "./PlayMoneyNoticeLayout";
import { isElevatorKey, isFloorMapKey, isStationRulesKey, isViewKey, KeyPress, stationShortcut } from "./Shortcuts";
import { StationOffer } from "./StationOffer";
import { stationSignScale } from "./StationSignLayout";
import { addReadoutText, createReadoutFrame } from "./StatusStrip";
import { FLOOR_MAP_LEFT_PX } from "./TopBarLayout";
import { Theme } from "./Theme";
import { viewportCssSize } from "./ViewportSize";

/** Q also gets up from a table, so a second press right after that joins nobody else's. */
const JUST_ARRIVED_MS = 800;

/** What a player sees over the casino floor: the settings and floor map buttons, and a sign for the station they stand at. */
export class FloorUI {
    private readonly layer = new Container("FloorUI_layer");
    private readonly scene: Scene;
    private readonly resizeObserver: Observer<Scene>;
    private offer: StationOffer | null = null;
    private sign: Container | null = null;
    private readonly notice: Rectangle;
    private isNoticeWanted = false;
    private readonly openedAt = performance.now();
    private signScale = 1;
    private readonly eyes = createThemedButton("viewButton", "", "secondary", "150px");
    private readonly elevator = createThemedButton("elevatorButton", "Elevator", "primary", "150px");

    constructor(
        private readonly guiRoot: AdvancedDynamicTexture,
        onOpenSettings: () => void,
        private readonly onOpenMap: () => void,
        private readonly onElevator: () => void,
        private readonly onChangeView: () => void,
    ) {
        // Only the controls take taps. The rest belong to the floor.
        this.layer.isHitTestVisible = false;
        guiRoot.addControl(this.layer);
        this.layer.addControl(createSettingsButton(guiRoot, onOpenSettings));
        this.layer.addControl(createFloorMapButton(guiRoot, FLOOR_MAP_LEFT_PX, onOpenMap));
        for (const [row, button, onPress] of [
            [1, this.eyes, onChangeView],
            [2, this.elevator, onElevator],
        ] as const) {
            placeUnderFloorMap(button, guiRoot, FLOOR_MAP_LEFT_PX, row);
            button.onPointerUpObservable.add(onPress);
            this.layer.addControl(button);
        }
        this.elevator.isVisible = false;
        // It can stand in front of anything, so nothing may show through.
        this.eyes.background = Theme.color.surface;
        this.notice = this.createNotice();
        this.scene = guiRoot.getScene()!;
        this.resizeObserver = this.scene.onBeforeRenderObservable.add(() => {
            if (this.sign !== null && this.fittingScale() !== this.signScale) {
                this.showOffer(this.offer);
            }
        });
    }

    /** Says over the carpet, clear of the neon signs, that nobody plays for money here. */
    private createNotice(): Rectangle {
        const notice = createReadoutFrame("playMoneyNotice");
        notice.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
        notice.isVisible = false;
        const text = addReadoutText(notice, "playMoneyText", 1);
        text.text = PLAY_MONEY_NOTICE.join(" ");
        fitToScreen(notice, this.guiRoot, (viewportWidthCss) => {
            const { width, height, bottom, fontSize } = playMoneyNoticeSize(viewportWidthCss, this.guiRoot.idealWidth);
            notice.width = `${width}px`;
            notice.height = `${height}px`;
            notice.top = `${-bottom}px`;
            text.fontSize = fontSize;
        });
        this.layer.addControl(notice);
        return notice;
    }

    /** A station's sign takes the notice's place for as long as it is up. */
    public showNotice(isShown: boolean): void {
        this.isNoticeWanted = isShown;
        this.placeNotice();
    }

    public showElevator(inside: boolean): void {
        this.elevator.isVisible = inside;
    }

    public showView(isBehind: boolean): void {
        if (this.eyes.textBlock) {
            this.eyes.textBlock.text = isBehind ? "My Own Eyes" : "From Behind";
        }
    }

    private placeNotice(): void {
        this.notice.isVisible = this.isNoticeWanted && this.sign === null;
    }

    /** Shows a station's sign in place of any other, or none. */
    public showOffer(offer: StationOffer | null): void {
        this.offer = offer;
        this.sign?.dispose();
        this.sign = null;
        if (offer !== null) {
            this.signScale = this.fittingScale();
            this.sign = createStationSign(offer, this.signScale);
            this.layer.addControl(this.sign);
        }
        this.placeNotice();
    }

    /** The keys for the buttons that a player sees now. */
    public get prompts(): Prompt[] {
        const { offer } = this;
        const prompts: Prompt[] = [];
        if (offer?.onSitDown !== undefined) {
            prompts.push(["E", offer.actionLabel ?? "Sit Down"]);
        }
        if (offer?.onJoinOnline !== undefined) {
            prompts.push(["Q", "Join Open Table"]);
        }
        if (offer?.onShowRules !== undefined) {
            prompts.push(["F", "Rules"]);
        }
        prompts.push(["M", "Floor Map"]);
        if (this.elevator.isVisible) {
            prompts.push(["E", "Elevator"]);
        }
        prompts.push(["V", this.eyes.textBlock?.text ?? ""]);
        return prompts;
    }

    /** Does what the first button of the sign does, if there is one. */
    public takeOffer(): void {
        this.offer?.onSitDown?.();
    }

    private fittingScale(): number {
        return stationSignScale(viewportCssSize(this.scene.getEngine()), this.guiRoot.idealWidth);
    }

    /** Returns true if the key did something. */
    public handleKey(press: KeyPress): boolean {
        const action = this.actionFor(press);
        action?.();
        return action !== undefined;
    }

    private actionFor(press: KeyPress): (() => void) | undefined {
        if (this.elevator.isVisible && isElevatorKey(press)) return this.onElevator;
        if (isFloorMapKey(press)) {
            return this.onOpenMap;
        }
        if (isViewKey(press)) {
            return this.onChangeView;
        }
        if (isStationRulesKey(press)) {
            return this.offer?.onShowRules;
        }
        switch (stationShortcut(press)) {
            case "sitDown":
                return this.offer?.onSitDown;
            case "join":
                return performance.now() - this.openedAt < JUST_ARRIVED_MS ? undefined : this.offer?.onJoinOnline;
            case null:
                return undefined;
        }
    }

    public dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.resizeObserver);
        this.layer.dispose();
    }
}
