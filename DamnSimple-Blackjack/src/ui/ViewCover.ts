import { ConfirmDialog } from "./factories/DialogFactory";
import { SettingsUI } from "./SettingsUI";

/** Whether a dialog or Settings lies over the 3D view, so that the player cannot act in it. */
export function isViewCovered(): boolean {
    return ConfirmDialog.isOpen() || SettingsUI.isOpen() || document.querySelector('[aria-modal="true"]') !== null;
}
