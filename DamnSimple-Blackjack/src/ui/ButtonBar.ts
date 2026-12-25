import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import type { Button } from "@babylonjs/gui/2D/controls/button";
import { BarControl, layoutButtonBar } from "./ButtonBarLayout";
import { ButtonVariant, createThemedButton, fitToScreen } from "./factories/ThemedControls";
import { Theme } from "./Theme";
import { viewportCssSize } from "./ViewportSize";

/** Puts a game's controls along the bottom of the screen, and sizes them again whenever the screen changes. */
export class ButtonBar<Id extends string> {
    /**
     * @param entries The controls in order from the left. Text inside one is sized with it.
     * @param firstRow How many of them stay in the upper row when the screen needs two.
     */
    constructor(
        private readonly root: AdvancedDynamicTexture,
        layer: Container,
        private readonly entries: readonly (BarControl<Id> & { readonly control: Control })[],
        private readonly firstRow: number,
    ) {
        for (const { control } of entries) {
            control.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            control.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
            layer.addControl(control);
        }
        fitToScreen(entries[0].control, root, () => this.place());
    }

    private layout() {
        const engine = this.root.getScene()!.getEngine();
        return layoutButtonBar(this.entries, this.firstRow, viewportCssSize(engine), this.root.idealWidth);
    }

    private place(): void {
        const { height, fontSize, places } = this.layout();
        places.forEach(({ centre, width, bottom }, index) => {
            const { control } = this.entries[index];
            control.width = `${width}px`;
            control.height = `${height}px`;
            control.left = `${centre}px`;
            control.top = `${-bottom}px`;
            control.fontSize = fontSize;
            if (control instanceof Rectangle) {
                control.cornerRadius = height / 2;
                control.children.forEach((child) => (child.fontSize = fontSize));
            }
        });
    }

    /** How much of the screen's height the bar covers, from the bottom. */
    public get coveredShare(): number {
        return this.layout().coveredShare;
    }
}

/** A button for the bar. The table is behind it, so nothing may show through. */
export function createBarButton(name: string, label: string, variant: ButtonVariant, onPress: () => void): Button {
    const button = createThemedButton(name, label, variant, "100px");
    if (variant === "secondary") {
        button.background = Theme.color.surface;
        button.disabledColor = Theme.color.surface;
    }
    button.onPointerUpObservable.add(onPress);
    return button;
}
