import { isColor } from "../../floor/CasinoMap";
import { looksLit } from "../../floor/SignColors";
import { MapPart } from "../MapEdits";
import { PartSetting, settingsOf } from "../PartSettings";
import { changeLook, LOOK_SCHEMES, schemeOf } from "../RoomLooks";
import { CASINO, problemsIn } from "./casino";

const HALL: MapPart = { kind: "room", id: "hall" };

const settingIn = (label: string, map = CASINO): PartSetting =>
    settingsOf(map, HALL).find((setting) => setting.label === label)!;
const type = (label: string, value: string | number, map = CASINO) =>
    (settingIn(label, map).set as (typed: string | number) => typeof CASINO)(value);
const hallIn = (map: typeof CASINO) => map.dressing.looks.hall;

describe("colour schemes", () => {
    it("have names of their own, colours that can be saved, and signs that look lit", () => {
        expect(new Set(LOOK_SCHEMES.map(({ name }) => name)).size).toBe(LOOK_SCHEMES.length);
        for (const { colors } of LOOK_SCHEMES) {
            Object.values(colors).forEach((color) => expect([color, isColor(color)]).toEqual([color, true]));
            expect(looksLit(colors.neon)).toBe(true);
        }
    });

    it.each(LOOK_SCHEMES)("gives a room every colour of $name, and leaves its design and brightness", (scheme) => {
        const map = changeLook(CASINO, "hall", { wallpaper: "stripes", brightness: 0.7 });
        const changed = type("Colour Scheme", scheme.name, map);
        expect(hallIn(changed)).toEqual({
            ...scheme.colors,
            style: "googie",
            emblem: "stars",
            wallpaper: "stripes",
            brightness: 0.7,
        });
        expect(settingIn("Colour Scheme", changed).value).toBe(scheme.name);
        expect(changed.dressing.looks.lounge).toBe(CASINO.dressing.looks.lounge);
        expect(problemsIn(changed)).toEqual([]);
    });

    it("are not claimed by a room with a colour of its own", () => {
        const map = type("Neon", "#ffffff", type("Colour Scheme", LOOK_SCHEMES[1].name));
        expect(hallIn(map).neon).toBe("#FFFFFF");
        expect(schemeOf(hallIn(map))).toBeNull();
        expect(settingIn("Colour Scheme", map).value).toBe("");
        expect(type("Colour Scheme", "", map)).toBe(map);
    });
});

describe("the look of a room", () => {
    it("can be copied whole from another room", () => {
        const map = changeLook(CASINO, "lounge", { wallpaper: "diamonds", brightness: 2 });
        const copied = type("Copy Look From", "lounge", map);
        expect(hallIn(copied)).toEqual(map.dressing.looks.lounge);
        expect(type("Copy Look From", "lounge", copied)).toBe(copied);
        expect(type("Copy Look From", "gone")).toBe(CASINO);
    });

    it("changes by hand, within limits", () => {
        expect(hallIn(type("Sign", "dice")).emblem).toBe("dice");
        expect(type("Sign", "tanks")).toBe(CASINO);
        expect(hallIn(type("Wallpaper", "plain")).wallpaper).toBe("plain");
        expect(hallIn(type("Ceiling Stars", "#abcdef")).ceilingMotif).toBe("#ABCDEF");
        expect(hallIn(type("Brightness", 50)).brightness).toBe(3);
        expect(type("Wallpaper", "tartan")).toBe(CASINO);
        expect(type("Walls", "teal")).toBe(CASINO);
        expect(type("Brightness", 0)).toBe(CASINO);
        expect(changeLook(CASINO, "gone", { brightness: 1 })).toBe(CASINO);
    });

    it("has no wallpaper or ceiling outdoors", () => {
        const labels = settingsOf(type("Around It", "hedge"), HALL).map(({ label }) => label);
        expect(labels).toEqual(expect.arrayContaining(["Hedge", "Lawn", "Neon", "Light", "Brightness"]));
        for (const indoors of ["Wallpaper", "Walls", "Design", "Ceiling", "Ceiling Stars", "Carpet"]) {
            expect(labels).not.toContain(indoors);
        }
    });

    it("warns about neon that leaves the signs dark", () => {
        expect(problemsIn(type("Neon", "#1E5BB8"))).toEqual(['room "hall" has neon so dark that its signs look unlit']);
    });
});
