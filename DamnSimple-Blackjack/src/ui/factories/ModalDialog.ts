import { isShortcutPress, KeyPress } from "../Shortcuts";
import { Theme } from "../Theme";
import { injectDialogStyles, injectStyles } from "./DialogStyles";
import { attachMarqueeFrame } from "./HtmlMarquee";

const MODAL_CSS = `
    .bj-dialog-base.bj-modal {
        position: fixed;
        inset: 0;
        height: fit-content;
        margin: auto;
        padding: 0;
        /* The bulbs sit on the border, which a browser's own style for dialogs cuts off. */
        overflow: visible;
    }
    .bj-modal::backdrop { background-color: ${Theme.color.scrim}; }
    .bj-modal .bj-dialog-header { cursor: default; }
    .bj-modal .bj-dialog-close-button { width: 44px; height: 44px; font-size: 16px; }
`;

export interface ModalOptions {
    readonly title: string;
    /** What a screen reader calls the button that closes it, such as "Close the floor map". */
    readonly closeLabel: string;
    readonly widthPx: number;
    /** What it shows. The element marked `autofocus` gets the keyboard. */
    readonly content: HTMLElement;
    /** The key that opened it, which closes it too. */
    readonly isCloseKey: (press: KeyPress) => boolean;
    /** Called when it closes for any reason. */
    readonly onClose: () => void;
}

/** A dialog that takes the whole page's attention until it closes. It opens as soon as it is made. */
export class ModalDialog {
    private readonly dialog = document.createElement("dialog");
    private readonly onClose: () => void;

    constructor({ title, closeLabel, widthPx, content, isCloseKey, onClose }: ModalOptions) {
        this.onClose = onClose;
        injectDialogStyles();
        injectStyles("modal-dialog-styles", MODAL_CSS);
        const { dialog } = this;
        dialog.className = "bj-dialog-base bj-modal";
        dialog.style.width = `min(${widthPx}px, calc(100vw - 16px))`;
        dialog.setAttribute("aria-label", title);
        // The game's own keys wait for as long as the page holds one of these.
        dialog.setAttribute("aria-modal", "true");

        const closeButton = createButton("bj-dialog-close-button", "✕", () => this.close());
        closeButton.setAttribute("aria-label", closeLabel);
        const header = createElement("div", "bj-dialog-header");
        header.append(createElement("span", "bj-dialog-title", title), closeButton);
        content.classList.add("bj-dialog-content");
        dialog.append(header, content);
        attachMarqueeFrame(dialog);

        this.closeOnPressOutside();
        dialog.addEventListener("close", () => this.close());
        dialog.addEventListener("keydown", (event) => {
            if (isShortcutPress(event) && isCloseKey(event)) {
                // Handled here, so that the game does not open the dialog again.
                event.preventDefault();
                this.close();
            }
        });
        document.body.append(dialog);
        dialog.showModal();
    }

    public close(): void {
        if (this.dialog.isConnected) {
            // Closing it first gives the keyboard back to whatever had it.
            this.dialog.close();
            this.dialog.remove();
            this.onClose();
        }
    }

    /** The end of the tap that opened the dialog must not close it, so a press has to start outside too. */
    private closeOnPressOutside(): void {
        const { dialog } = this;
        let startedOutside = false;
        const isOutside = ({ target, clientX, clientY }: MouseEvent): boolean => {
            const { left, right, top, bottom } = dialog.getBoundingClientRect();
            return target === dialog && (clientX < left || clientX > right || clientY < top || clientY > bottom);
        };
        dialog.addEventListener("pointerdown", (event) => {
            startedOutside = isOutside(event);
        });
        dialog.addEventListener("click", (event) => {
            if (startedOutside && isOutside(event)) {
                this.close();
            }
        });
    }
}

export function createElement(tag: string, className = "", text = ""): HTMLElement {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = text;
    return made;
}

export function createButton(className: string, label: string, onPress: () => void): HTMLButtonElement {
    const made = createElement("button", className, label) as HTMLButtonElement;
    made.type = "button";
    made.addEventListener("click", onPress);
    return made;
}
