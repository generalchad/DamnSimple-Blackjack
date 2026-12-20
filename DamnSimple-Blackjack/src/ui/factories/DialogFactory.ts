// src/ui/factories/DialogFactory.ts
import { KeyboardEventTypes, KeyboardInfo, Nullable, Observer, Scene } from "@babylonjs/core";
import { AdvancedDynamicTexture, Rectangle, StackPanel, Control } from "@babylonjs/gui";
import { injectDialogStyles } from "./DialogStyles";
import { attachMarqueeFrame } from "./HtmlMarquee";
import { MarqueeFrame } from "./MarqueeFrame";
import { MARQUEE_FRAME } from "../MarqueeFrameLayout";
import { Theme } from "../Theme";
import {
    createBodyText,
    createRow,
    createSignHeading,
    createSpacer,
    createThemedButton,
    createThemedPanel,
} from "./ThemedControls";

/**
 * Base class for a draggable HTML dialog window that overlays the canvas.
 */
export abstract class DynamicDialog {
    protected dialogElement: HTMLElement;
    protected contentElement: HTMLElement;
    private isVisible: boolean = false;

    // Dragging properties
    private dragOffsetX: number = 0;
    private dragOffsetY: number = 0;
    private isDragging: boolean = false;

    constructor(id: string, title: string, initialPos: { left: string; top: string }, onClose?: () => void) {
        injectDialogStyles();

        this.dialogElement = document.createElement("div");
        this.dialogElement.id = id;
        this.dialogElement.className = "bj-dialog-base bj-dialog-draggable";
        this.dialogElement.style.left = initialPos.left;
        this.dialogElement.style.top = initialPos.top;

        const header = this.createHeader(title, onClose);
        this.dialogElement.appendChild(header);

        this.contentElement = document.createElement("div");
        this.contentElement.className = "bj-dialog-content";
        this.dialogElement.appendChild(this.contentElement);

        document.body.appendChild(this.dialogElement);
        this.makeDraggable(this.dialogElement, header);
    }

    private createHeader(title: string, onClose?: () => void): HTMLElement {
        const header = document.createElement("div");
        header.className = "bj-dialog-header";

        const titleSpan = document.createElement("span");
        titleSpan.className = "bj-dialog-title";
        titleSpan.textContent = title;
        header.appendChild(titleSpan);

        if (onClose) {
            const closeButton = document.createElement("button");
            closeButton.className = "bj-dialog-close-button";
            closeButton.innerHTML = "&#x2715;";
            closeButton.title = `Close ${title}`;
            closeButton.onclick = (e) => {
                e.stopPropagation();
                onClose();
            };
            header.appendChild(closeButton);
        }
        return header;
    }

    protected makeDraggable(element: HTMLElement, handle: HTMLElement): void {
        handle.onmousedown = (e) => {
            // Prevent dragging when clicking on buttons inside the handle
            if ((e.target as HTMLElement).closest("button")) {
                return;
            }

            this.onDragStart(e, element);
        };
    }

    protected onDragStart(e: MouseEvent, element: HTMLElement): void {
        this.isDragging = true;
        this.dragOffsetX = e.clientX - element.offsetLeft;
        this.dragOffsetY = e.clientY - element.offsetTop;

        document.onmousemove = this.dragElement.bind(this);
        document.onmouseup = this.stopDragElement.bind(this);
        e.preventDefault();
    }

    private dragElement(e: MouseEvent): void {
        if (this.isDragging) {
            e.preventDefault();
            let newLeft = e.clientX - this.dragOffsetX;
            let newTop = e.clientY - this.dragOffsetY;

            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const elWidth = this.dialogElement.offsetWidth;
            const elHeight = this.dialogElement.offsetHeight;

            newLeft = Math.max(0, Math.min(newLeft, viewportWidth - elWidth));
            newTop = Math.max(0, Math.min(newTop, viewportHeight - elHeight));

            this.dialogElement.style.left = newLeft + "px";
            this.dialogElement.style.top = newTop + "px";
        }
    }

    private stopDragElement(): void {
        if (this.isDragging) {
            this.isDragging = false;
            document.onmousemove = null;
            document.onmouseup = null;
        }
    }

    public show(): void {
        this.dialogElement.style.display = "block";
        this.isVisible = true;
    }

    public hide(): void {
        this.dialogElement.style.display = "none";
        this.isVisible = false;
    }

    public toggle(visible?: boolean): void {
        const shouldBeVisible = typeof visible === "undefined" ? !this.isVisible : visible;
        if (shouldBeVisible) {
            this.show();
        } else {
            this.hide();
        }
    }

    public dispose(): void {
        if (this.dialogElement) {
            this.dialogElement.remove();
        }
    }
}

/**
 * A modal dialog for custom user input.
 */
export class CustomPromptDialog extends DynamicDialog {
    public static show(message: string, defaultValue: string, onConfirm: (value: string | null) => void): void {
        let escapeListener: ((event: KeyboardEvent) => void) | null = null;

        const closePrompt = (isCancel: boolean, value?: string) => {
            if (escapeListener) document.removeEventListener("keydown", escapeListener);
            if (overlay) overlay.remove();
            onConfirm(isCancel ? null : (value ?? ""));
        };

        const overlay = document.createElement("div");
        overlay.className = "debug-prompt-overlay";
        overlay.onclick = () => closePrompt(true);

        const prompt = new CustomPromptDialog("prompt-dialog-wrapper", "Set Value", { left: "auto", top: "auto" }, () =>
            closePrompt(true),
        );
        const dialog = prompt.dialogElement;
        dialog.className = "debug-prompt-dialog bj-dialog-base";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-label", "Set Value");
        dialog.onclick = (e) => e.stopPropagation();

        const content = prompt.contentElement;
        const p = document.createElement("p");
        p.textContent = message;
        const input = document.createElement("input");
        input.type = "number";
        input.value = defaultValue;
        input.onkeydown = (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                closePrompt(false, input.value);
            } else if (e.key === "Escape") {
                e.preventDefault();
                closePrompt(true);
            }
        };
        const buttonsDiv = document.createElement("div");
        buttonsDiv.className = "debug-prompt-buttons";
        const confirmButton = document.createElement("button");
        confirmButton.textContent = "Confirm";
        confirmButton.className = "debug-prompt-confirm";
        confirmButton.onclick = () => closePrompt(false, input.value);
        const cancelButton = document.createElement("button");
        cancelButton.textContent = "Cancel";
        cancelButton.className = "debug-prompt-cancel";
        cancelButton.onclick = () => closePrompt(true);
        buttonsDiv.appendChild(cancelButton);
        buttonsDiv.appendChild(confirmButton);
        content.appendChild(p);
        content.appendChild(input);
        content.appendChild(buttonsDiv);
        attachMarqueeFrame(dialog);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        input.focus();
        input.select();

        escapeListener = (event: KeyboardEvent) => {
            if (event.key === "Escape") closePrompt(true);
        };
        document.addEventListener("keydown", escapeListener);
    }
}

export interface ConfirmDialogOptions {
    title: string;
    message: string;
    /** Names the action, such as "Reset funds", so the button says what it does. */
    confirmLabel: string;
    /** True when confirming throws something away; the confirm button is then drawn as a warning. */
    isDestructive: boolean;
}

/**
 * A modal confirmation drawn in Babylon GUI, over whatever the texture already shows.
 * Cancel, a click outside the panel, and Escape all dismiss it without confirming.
 */
export class ConfirmDialog {
    private static readonly PANEL_WIDTH_PX = 500;
    private static readonly PADDING_PX = MARQUEE_FRAME.bandWidth + 24;
    private static readonly FADE_IN_MS = 140;

    public static show(guiTexture: AdvancedDynamicTexture, options: ConfirmDialogOptions, onConfirm: () => void): void {
        const scene = guiTexture.getScene();
        const contentWidth = `${ConfirmDialog.PANEL_WIDTH_PX - 2 * ConfirmDialog.PADDING_PX}px`;

        const scrim = new Rectangle("confirmDialogContainer");
        scrim.width = 1.0;
        scrim.height = 1.0;
        scrim.thickness = 0;
        scrim.background = Theme.color.scrim;
        scrim.zIndex = 100;
        guiTexture.addControl(scrim);

        const panel = createThemedPanel("confirmDialogPanelContainer", `${ConfirmDialog.PANEL_WIDTH_PX}px`);
        panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
        // The marquee draws the border.
        panel.thickness = 0;
        panel.cornerRadius = MARQUEE_FRAME.cornerRadius;
        // Without this a click on the panel bubbles up to the scrim and dismisses the dialog.
        panel.isPointerBlocker = true;
        scrim.addControl(panel);

        panel.addControl(new MarqueeFrame("confirmDialogMarquee", scene));

        const stack = new StackPanel("confirmDialogPanel");
        stack.width = contentWidth;
        stack.paddingTop = `${ConfirmDialog.PADDING_PX}px`;
        stack.paddingBottom = `${ConfirmDialog.PADDING_PX}px`;
        panel.addControl(stack);

        stack.addControl(createSignHeading("confirmTitle", options.title, 34));
        stack.addControl(createSpacer("8px"));
        const message = createBodyText("confirmText", options.message);
        message.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        stack.addControl(message);
        stack.addControl(createSpacer("24px"));

        const fadeObserver = scene ? ConfirmDialog.fadeIn(scene, scrim, panel) : null;
        let keyboardObserver: Nullable<Observer<KeyboardInfo>> = null;
        const close = () => {
            scene?.onKeyboardObservable.remove(keyboardObserver);
            scene?.onBeforeRenderObservable.remove(fadeObserver);
            guiTexture.removeControl(scrim);
            scrim.dispose();
        };
        keyboardObserver =
            scene?.onKeyboardObservable.add((info) => {
                if (info.type === KeyboardEventTypes.KEYDOWN && info.event.key === "Escape") {
                    close();
                }
            }) ?? null;

        const cancelButton = createThemedButton("noButton", "Cancel", "secondary", "120px");
        cancelButton.onPointerUpObservable.add(close);

        const confirmButton = createThemedButton(
            "yesButton",
            options.confirmLabel,
            options.isDestructive ? "danger" : "primary",
            "170px",
        );
        confirmButton.onPointerUpObservable.add(() => {
            close();
            onConfirm();
        });

        const buttons = createRow("confirmButtonsPanel", "46px", 12, [cancelButton, confirmButton]);
        buttons.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        stack.addControl(buttons);

        scrim.onPointerUpObservable.add(close);
    }

    /** Fades the scrim in and lets the panel settle from slightly small, so the dialog does not pop. */
    private static fadeIn(scene: Scene, scrim: Rectangle, panel: Rectangle): Nullable<Observer<Scene>> {
        const startedAt = performance.now();
        const settleFrom = 0.96;
        scrim.alpha = 0;
        const observer = scene.onBeforeRenderObservable.add(() => {
            const progress = Math.min(1, (performance.now() - startedAt) / ConfirmDialog.FADE_IN_MS);
            const eased = 1 - (1 - progress) ** 3;
            scrim.alpha = eased;
            panel.scaleX = panel.scaleY = settleFrom + (1 - settleFrom) * eased;
            if (progress === 1) {
                scene.onBeforeRenderObservable.remove(observer);
            }
        });
        return observer;
    }
}
