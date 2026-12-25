import { HOLD_MS, PressGesture } from "../PressGesture";

describe("PressGesture", () => {
    let heard: string[];
    let gesture: PressGesture<string>;

    beforeEach(() => {
        jest.useFakeTimers();
        heard = [];
        gesture = new PressGesture<string>(
            (target) => heard.push(`tap ${target}`),
            (target) => heard.push(`hold ${target}`),
        );
    });
    afterEach(() => jest.useRealTimers());

    it("taps when the press ends in time, even if the finger slipped a little", () => {
        gesture.down("tie", 100, 100);
        gesture.move(104, 97);
        jest.advanceTimersByTime(HOLD_MS - 1);
        gesture.up();
        jest.runAllTimers();
        expect(heard).toEqual(["tap tie"]);
    });

    it("holds once, and the release after it is not a tap", () => {
        gesture.down("tie", 100, 100);
        jest.advanceTimersByTime(HOLD_MS);
        expect(heard).toEqual(["hold tie"]);
        gesture.up();
        jest.runAllTimers();
        expect(heard).toEqual(["hold tie"]);
    });

    it("does nothing for a press that slid away or was cut off", () => {
        gesture.down("tie", 100, 100);
        gesture.move(100, 120);
        gesture.up();
        gesture.down("player", 0, 0);
        gesture.cancel();
        gesture.up();
        jest.runAllTimers();
        expect(heard).toEqual([]);
    });

    it("follows only the newest press", () => {
        gesture.down("tie", 0, 0);
        gesture.down("player", 50, 0);
        gesture.up();
        jest.runAllTimers();
        expect(heard).toEqual(["tap player"]);
    });
});
