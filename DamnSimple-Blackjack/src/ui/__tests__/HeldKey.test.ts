import { HeldKey } from "../HeldKey";

it("does a press once, then goes on, and faster after a while", () => {
    const key = new HeldKey();
    const runs: boolean[] = [];
    key.press((isFast) => runs.push(isFast));
    key.update(0.2);
    expect(runs).toEqual([false]);
    key.update(0.5);
    expect(runs.length).toBeGreaterThan(5);
    expect(runs).not.toContain(true);
    key.update(1);
    expect(runs.at(-1)).toBe(true);
    const count = runs.length;
    key.letGo();
    key.update(5);
    expect(runs).toHaveLength(count);
});
