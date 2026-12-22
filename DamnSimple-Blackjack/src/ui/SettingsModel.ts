import type { TableMode } from "../game/TableSession";

export type SettingsTab = "display" | "game" | "online";

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
    display: "Display",
    game: "Game",
    online: "Online",
};

/** The tabs to offer. Recovery codes need a multiplayer service, but not an online table. */
export function settingsTabs(mode: TableMode, multiplayerConfigured: boolean): SettingsTab[] {
    return mode === "online" || multiplayerConfigured ? ["display", "game", "online"] : ["display", "game"];
}

/** What to tell a player who could not get a recovery code. */
export function recoveryCodeErrorMessage(error: string): string {
    switch (error) {
        case "NOT_CONNECTED":
            return "Not connected to the online service. Please try again.";
        case "RATE_LIMITED":
            return "Too many attempts. Please wait before trying again.";
        case "NO_SESSION":
            return "Your online session is not active. Return to the online table and try again.";
        default:
            return "Could not create a recovery code right now. Please try again.";
    }
}
