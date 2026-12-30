import { recoveryCodeErrorMessage, settingsTabs } from "../SettingsModel";

describe("settingsTabs", () => {
    it("offers recovery only where there is an online service", () => {
        expect(settingsTabs("solo", false, true, false)).toEqual(["character", "display", "game", "rules"]);
        expect(settingsTabs("solo", true, true, false)).toEqual(["character", "display", "game", "rules", "online"]);
        expect(settingsTabs("online", true, true, false)).toEqual(["character", "display", "game", "rules", "online"]);
    });

    it("keeps recovery at an online table whatever the page says", () => {
        expect(settingsTabs("online", false, true, false)).toContain("online");
    });

    it("shows house rules only at a table", () => {
        expect(settingsTabs("solo", true, false, false)).toEqual(["character", "display", "game", "online"]);
    });
});

describe("the controls tab", () => {
    it("shows only where there is a mouse to set", () => {
        expect(settingsTabs("solo", false, false, true)).toEqual(["character", "display", "controls", "game"]);
        expect(settingsTabs("solo", false, false, false)).toEqual(["character", "display", "game"]);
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
