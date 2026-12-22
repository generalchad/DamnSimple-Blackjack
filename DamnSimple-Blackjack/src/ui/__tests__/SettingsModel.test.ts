import { recoveryCodeErrorMessage, settingsTabs } from "../SettingsModel";

describe("settingsTabs", () => {
    it("offers recovery only where there is an online service", () => {
        expect(settingsTabs("solo", false)).toEqual(["display", "game"]);
        expect(settingsTabs("solo", true)).toEqual(["display", "game", "online"]);
        expect(settingsTabs("online", true)).toEqual(["display", "game", "online"]);
    });

    it("keeps recovery at an online table whatever the page says", () => {
        expect(settingsTabs("online", false)).toContain("online");
    });
});

describe("recoveryCodeErrorMessage", () => {
    it("tells the player what to do about each known problem", () => {
        const messages = ["NOT_CONNECTED", "RATE_LIMITED", "NO_SESSION", "SOMETHING_ELSE"].map(
            recoveryCodeErrorMessage,
        );
        expect(new Set(messages).size).toBe(messages.length);
        expect(messages.every((message) => !message.includes("_"))).toBe(true);
    });
});
