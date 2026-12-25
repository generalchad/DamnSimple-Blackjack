import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { createStationSign } from "./factories/StationSign";
import { createFloorMapButton, createSettingsButton } from "./factories/ThemedControls";
import { isFloorMapKey, isRulesKey, KeyPress, welcomeShortcut } from "./Shortcuts";
import { StationOffer } from "./StationOffer";
import { stationSignScale } from "./StationSignLayout";
import { viewportCssSize } from "./ViewportSize";

/** What a player sees over the casino floor: the settings and floor map buttons, and a sign for the station they stand at. */
export class FloorUI {
    private readonly layer = new Container("FloorUI_layer");
    private readonly scene: Scene;
    private readonly resizeObserver: Observer<Scene>;
    private offer: StationOffer | null = null;
    private sign: Container | null = null;
    private signScale = 1;

    constructor(
        private readonly guiRoot: AdvancedDynamicTexture,
        onOpenSettings: () => void,
        private readonly onOpenMap: () => void,
    ) {
        // Only the controls take taps. The rest belong to the floor.
        this.layer.isHitTestVisible = false;
        guiRoot.addControl(this.layer);
        this.layer.addControl(createSettingsButton(guiRoot, onOpenSettings));
        this.layer.addControl(createFloorMapButton(guiRoot, 20, onOpenMap));
        this.scene = guiRoot.getScene()!;
        this.resizeObserver = this.scene.onBeforeRenderObservable.add(() => {
            if (this.sign !== null && this.fittingScale() !== this.signScale) {
                this.showOffer(this.offer);
            }
        });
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
        if (isFloorMapKey(press)) {
            return this.onOpenMap;
        }
        if (isRulesKey(press)) {
            return this.offer?.onShowRules;
        }
        switch (welcomeShortcut(press)) {
            case "sitDown":
                return this.offer?.onSitDown;
            case "join":
                return this.offer?.onJoinOnline;
            case null:
                return undefined;
        }
    }

    public dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.resizeObserver);
        this.layer.dispose();
    }
}
