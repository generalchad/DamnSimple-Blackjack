import { WalkKeys } from "../WalkKeys";

const key = (code: string, name = code) => ({ code, key: name });
const REST = { forward: 0, sideways: 0, turn: 0 };

describe("walking keys", () => {
    it("walk while held, by letter or arrow", () => {
        const keys = new WalkKeys();
        expect(keys.press(key("KeyW"))).toBe(true);
        expect(keys.press(key("ArrowUp"))).toBe(true);
        expect(keys.press(key("ArrowRight"))).toBe(true);
        expect(keys.input).toEqual({ forward: 1, sideways: 0, turn: 1 });
        keys.release(key("KeyW"));
        expect(keys.input.forward).toBe(1);
        keys.release(key("ArrowUp"));
        keys.release(key("ArrowRight"));
        expect(keys.input).toEqual(REST);
    });

    it("cancel out when opposite", () => {
        const keys = new WalkKeys();
        keys.press(key("KeyA"));
        keys.press(key("KeyD"));
        expect(keys.input).toEqual(REST);
    });

    it("leave other keys alone", () => {
        const keys = new WalkKeys();
        expect(keys.press(key("KeyQ"))).toBe(false);
        expect(keys.input).toEqual(REST);
    });

    it("all let go with Command, whose release hides theirs", () => {
        const keys = new WalkKeys();
        keys.press(key("KeyW"));
        keys.release(key("MetaLeft", "Meta"));
        expect(keys.input).toEqual(REST);
    });
});
