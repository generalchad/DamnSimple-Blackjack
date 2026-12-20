import { RedeemRecoveryCodeResult } from "../../multiplayer/OnlineClient";
import { Theme } from "../Theme";
import { injectDialogStyles } from "./DialogStyles";
import { attachMarqueeFrame } from "./HtmlMarquee";

export interface RecoveryCodeDisplayOptions {
    title?: string;
    message?: string;
    onClose?: () => void;
}

interface MountedDialog {
    content: HTMLElement;
    close: () => void;
}

let activeDialogCleanup: (() => void) | null = null;

function closeActiveDialog(): void {
    const cleanup = activeDialogCleanup;
    activeDialogCleanup = null;
    cleanup?.();
}

/** Closes any open recovery dialog, as when the scene that opened it is disposed. */
export function closeActiveRecoveryDialog(): void {
    closeActiveDialog();
}

function createMessageParagraph(text: string): HTMLParagraphElement {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    paragraph.style.margin = "0 0 14px 0";
    paragraph.style.color = Theme.color.textMuted;
    paragraph.style.fontSize = "15px";
    paragraph.style.lineHeight = "1.5";
    return paragraph;
}

function createButtonRow(): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "debug-prompt-buttons";
    row.style.marginTop = "18px";
    return row;
}

function createDialogButton(label: string, isPrimary: boolean): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = isPrimary ? "debug-prompt-confirm" : "debug-prompt-cancel";
    return button;
}

function selectElementText(element: HTMLElement): void {
    const selection = window.getSelection();
    if (selection === null) {
        return;
    }
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
}

function mountDialog(title: string, onClose?: () => void): MountedDialog {
    closeActiveDialog();
    injectDialogStyles();

    const overlay = document.createElement("div");
    overlay.className = "debug-prompt-overlay";
    overlay.setAttribute("role", "presentation");

    const dialog = document.createElement("div");
    dialog.className = "debug-prompt-dialog bj-dialog-base";
    dialog.style.width = "min(460px, 92vw)";
    dialog.style.minWidth = "0";
    dialog.style.maxWidth = "92vw";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", title);

    let closed = false;
    const close = (): void => {
        if (closed) {
            return;
        }
        closed = true;
        document.removeEventListener("keydown", keydownListener);
        overlay.remove();
        if (activeDialogCleanup === close) {
            activeDialogCleanup = null;
        }
        onClose?.();
    };
    const keydownListener = (event: KeyboardEvent): void => {
        if (event.key === "Escape") {
            event.preventDefault();
            close();
        }
    };

    const header = document.createElement("div");
    header.className = "bj-dialog-header";
    // This dialog stays pinned; the shared header cursor is for draggable debug windows.
    header.style.cursor = "default";

    const titleSpan = document.createElement("span");
    titleSpan.className = "bj-dialog-title";
    titleSpan.textContent = title;

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "bj-dialog-close-button";
    closeButton.innerHTML = "&#x2715;";
    closeButton.title = `Close ${title}`;
    closeButton.setAttribute("aria-label", `Close ${title}`);
    closeButton.onclick = (event) => {
        event.stopPropagation();
        close();
    };

    header.appendChild(titleSpan);
    header.appendChild(closeButton);
    dialog.appendChild(header);

    const content = document.createElement("div");
    content.className = "bj-dialog-content";
    dialog.appendChild(content);

    attachMarqueeFrame(dialog);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.addEventListener("keydown", keydownListener);
    activeDialogCleanup = close;

    return { content, close };
}

function showRecoveryCodeDisplayWithTitle(
    code: string,
    title: string,
    message: string | undefined,
    onClose?: () => void,
): void {
    const dialog = mountDialog(title, onClose);
    const { content } = dialog;

    if (message !== undefined) {
        content.appendChild(createMessageParagraph(message));
    }

    const codeBlock = document.createElement("div");
    codeBlock.textContent = code;
    codeBlock.setAttribute("aria-label", "Recovery code");
    codeBlock.tabIndex = 0;
    codeBlock.style.padding = "12px 14px";
    codeBlock.style.marginBottom = "14px";
    codeBlock.style.border = `1px solid ${Theme.color.border}`;
    codeBlock.style.borderRadius = `${Theme.radius.control}px`;
    codeBlock.style.backgroundColor = Theme.color.surfaceRaised;
    codeBlock.style.color = Theme.color.text;
    codeBlock.style.fontFamily = "monospace";
    codeBlock.style.fontSize = "18px";
    codeBlock.style.lineHeight = "1.5";
    codeBlock.style.letterSpacing = "0.04em";
    codeBlock.style.wordBreak = "break-all";
    codeBlock.style.setProperty("user-select", "all");
    codeBlock.style.setProperty("-webkit-user-select", "all");
    content.appendChild(codeBlock);

    const warning = document.createElement("p");
    warning.textContent =
        "Save this code privately. Anyone with this code can claim your online chip balance. It will not be shown again.";
    warning.style.margin = "0";
    warning.style.color = Theme.color.mustard;
    warning.style.fontSize = "14px";
    warning.style.fontWeight = "600";
    warning.style.lineHeight = "1.45";
    content.appendChild(warning);

    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.style.margin = "10px 0 0 0";
    status.style.minHeight = "18px";
    status.style.color = Theme.color.textMuted;
    status.style.fontSize = "13px";
    status.style.textAlign = "right";

    const buttons = createButtonRow();
    const copyButton = createDialogButton("Copy", false);
    const doneButton = createDialogButton("Done", true);

    copyButton.onclick = () => {
        const clipboard: Clipboard | undefined = navigator.clipboard;
        if (clipboard === undefined || typeof clipboard.writeText !== "function") {
            status.textContent = "Select and copy";
            selectElementText(codeBlock);
            return;
        }
        clipboard.writeText(code).then(
            () => {
                status.textContent = "Copied";
            },
            () => {
                status.textContent = "Select and copy";
                selectElementText(codeBlock);
            },
        );
    };
    doneButton.onclick = () => dialog.close();

    buttons.appendChild(copyButton);
    buttons.appendChild(doneButton);
    content.appendChild(buttons);
    content.appendChild(status);

    // Focusing Done scrolled the one-time code out of view on short screens.
    codeBlock.focus();
}

/**
 * Shows a one-time recovery code in a selectable monospace dialog with clipboard support.
 */
export function showRecoveryCodeDisplay(code: string, options: RecoveryCodeDisplayOptions = {}): void {
    showRecoveryCodeDisplayWithTitle(code, options.title ?? "Recovery Code", options.message, options.onClose);
}

function formatRedeemError(result: Extract<RedeemRecoveryCodeResult, { ok: false }>): string {
    if (result.error === "INVALID_RECOVERY_CODE") {
        return "That recovery code was not recognized. Check the code and try again.";
    }
    if (result.error === "RATE_LIMITED") {
        if (result.retryAfterMs !== undefined && Number.isFinite(result.retryAfterMs)) {
            const seconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
            return `Too many attempts. Please wait ${seconds} ${seconds === 1 ? "second" : "seconds"} before trying again.`;
        }
        return "Too many attempts. Please wait before trying again.";
    }
    if (result.error === "NOT_CONNECTED") {
        return "Could not reach the online service. Check your connection and try again.";
    }
    return "That recovery code could not be redeemed right now. Please try again.";
}

/**
 * Prompts for a saved recovery code, shows inline errors, and displays the rotated code on success.
 */
export function showRecoveryCodeRedeem(
    onSubmit: (code: string) => Promise<RedeemRecoveryCodeResult>,
    onSuccess?: (result: Extract<RedeemRecoveryCodeResult, { ok: true }>) => void,
): void {
    let dialogActive = true;
    const dialog = mountDialog("Redeem Recovery Code", () => {
        dialogActive = false;
    });
    const { content } = dialog;

    content.appendChild(
        createMessageParagraph("Enter your saved recovery code to restore your online guest balance on this site."),
    );

    const form = document.createElement("form");
    form.style.margin = "0";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Paste your recovery code";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", "Recovery code");
    input.style.boxSizing = "border-box";
    input.style.width = "100%";
    input.style.marginBottom = "12px";
    input.style.padding = "10px 12px";
    input.style.border = `2px solid ${Theme.color.border}`;
    input.style.borderRadius = `${Theme.radius.control}px`;
    input.style.backgroundColor = Theme.color.surfaceRaised;
    input.style.color = Theme.color.text;
    input.style.fontFamily = "monospace";
    input.style.fontSize = "16px";
    input.style.setProperty("color-scheme", "dark");
    form.appendChild(input);

    const errorText = document.createElement("p");
    errorText.setAttribute("role", "alert");
    errorText.style.margin = "0 0 12px 0";
    errorText.style.color = Theme.color.danger;
    errorText.style.fontSize = "14px";
    errorText.style.lineHeight = "1.4";
    errorText.hidden = true;
    form.appendChild(errorText);

    const buttons = createButtonRow();
    buttons.style.marginTop = "6px";
    const cancelButton = createDialogButton("Cancel", false);
    const redeemButton = createDialogButton("Redeem", true);
    redeemButton.type = "submit";
    buttons.appendChild(cancelButton);
    buttons.appendChild(redeemButton);
    form.appendChild(buttons);
    content.appendChild(form);

    let submitting = false;
    const showError = (message: string): void => {
        errorText.textContent = message;
        errorText.hidden = false;
    };
    const setSubmitting = (isSubmitting: boolean): void => {
        submitting = isSubmitting;
        input.disabled = isSubmitting;
        redeemButton.disabled = isSubmitting;
        redeemButton.style.opacity = isSubmitting ? "0.6" : "1";
    };

    const submit = async (): Promise<void> => {
        if (submitting) {
            return;
        }
        const code = input.value.trim();
        if (code.length === 0) {
            showError("Enter the recovery code from where you saved it.");
            input.focus();
            return;
        }
        errorText.hidden = true;
        setSubmitting(true);
        let result: RedeemRecoveryCodeResult = { ok: false, error: "REQUEST_FAILED" };
        try {
            result = await onSubmit(code);
        } catch {
            result = { ok: false, error: "REQUEST_FAILED" };
        }
        if (!dialogActive) {
            return;
        }
        if (!result.ok) {
            setSubmitting(false);
            showError(formatRedeemError(result));
            input.focus();
            return;
        }
        dialog.close();
        onSuccess?.(result);
        showRecoveryCodeDisplay(result.newRecoveryCode, {
            title: "New Recovery Code",
            message:
                "Your online balance was restored. Save this new one-time code privately — your old code no longer works and previous browser sessions were signed out.",
        });
    };

    cancelButton.onclick = () => dialog.close();
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        void submit();
    });

    input.focus();
}
