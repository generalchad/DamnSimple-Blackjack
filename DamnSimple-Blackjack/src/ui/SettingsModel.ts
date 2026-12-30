import type { TableMode } from "../game/TableSession";

export type SettingsTab = "character" | "display" | "controls" | "game" | "rules" | "online";

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
    character: "Character",
    display: "Display",
    controls: "Controls",
    game: "Game",
    rules: "Rules",
    online: "Online",
};

/**
 * The tabs to offer. House rules belong to a table, so there are none to show on the casino floor. Recovery codes
 * need a multiplayer service, but not an online table. The only control to set is the mouse.
 */
export function settingsTabs(
    mode: TableMode,
    multiplayerConfigured: boolean,
    isAtTable: boolean,
    hasMouse: boolean,
): SettingsTab[] {
    const offered: Record<SettingsTab, boolean> = {
        character: true,
        display: true,
        controls: hasMouse,
        game: true,
        rules: isAtTable,
        online: mode === "online" || multiplayerConfigured,
    };
    return (Object.keys(offered) as SettingsTab[]).filter((tab) => offered[tab]);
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
