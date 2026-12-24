import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import {
    createFloorMapButton,
    createLabel,
    createRow,
    createSettingsButton,
    createSignHeading,
    createSpacer,
    createThemedButton,
    createThemedPanel,
} from "./factories/ThemedControls";
import { isFloorMapKey, KeyPress, welcomeShortcut } from "./Shortcuts";
import { StationOffer } from "./StationOffer";

const BUTTON_HEIGHT = "46px";

/** What a player sees over the casino floor: the settings and floor map buttons, and a card for the station they stand at. */
export class FloorUI {
    private readonly layer = new Container("FloorUI_layer");
    private offer: StationOffer | null = null;
    private card: Rectangle | null = null;

    constructor(
        guiRoot: AdvancedDynamicTexture,
        onOpenSettings: () => void,
        private readonly onOpenMap: () => void,
    ) {
        // Only the controls take taps. The rest belong to the floor.
        this.layer.isHitTestVisible = false;
        guiRoot.addControl(this.layer);
        this.layer.addControl(createSettingsButton(onOpenSettings));
        this.layer.addControl(createFloorMapButton(guiRoot, 20, onOpenMap));
    }

    /** Shows a station's card in place of any other, or none. */
    public showOffer(offer: StationOffer | null): void {
        this.offer = offer;
        this.card?.dispose();
        this.card = offer === null ? null : this.createCard(offer);
    }

    private createCard({ name, onSitDown, onJoinOnline }: StationOffer): Rectangle {
        const buttons: Control[] = [];
        const addButton = (id: string, label: string, variant: "primary" | "neon", action?: () => void): void => {
            if (action !== undefined) {
                const button = createThemedButton(id, label, variant, "200px");
                button.onPointerUpObservable.add(() => action());
                buttons.push(button);
            }
        };
        addButton("floorSitDownButton", "Sit Down", "primary", onSitDown);
        addButton("floorJoinOnlineButton", "Join Open Table", "neon", onJoinOnline);

        const card = createThemedPanel("stationCard", "480px");
        card.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
        card.top = "-28px";
        const stack = new StackPanel("stationCardStack");
        stack.width = "430px";
        stack.addControl(createSpacer("14px"));
        stack.addControl(createSignHeading("stationName", name, 32));
        stack.addControl(createSpacer("10px"));
        if (buttons.length === 0) {
            const label = createLabel("stationClosed", "Opening soon");
            label.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            stack.addControl(label);
        } else {
            stack.addControl(createRow("stationButtons", BUTTON_HEIGHT, 16, buttons));
        }
        stack.addControl(createSpacer("20px"));
        card.addControl(stack);
        this.layer.addControl(card);
        return card;
    }

    /** Returns true if the key did something. */
    public handleKey(press: KeyPress): boolean {
        if (isFloorMapKey(press)) {
            this.onOpenMap();
            return true;
        }
        const shortcut = welcomeShortcut(press);
        const action = shortcut === "join" ? this.offer?.onJoinOnline : this.offer?.onSitDown;
        if (shortcut === null || action === undefined) {
            return false;
        }
        action();
        return true;
    }

    public dispose(): void {
        this.layer.dispose();
    }
}
