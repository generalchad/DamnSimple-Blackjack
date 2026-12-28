import { ElevatorRide } from "../ElevatorRide";

it("opens on arrival without changing floors", () => {
    const arrival = new ElevatorRide();
    const show = jest.fn();
    expect(arrival.step(0, false, show)).toBe(false);
    expect(show).toHaveBeenLastCalledWith(0);
    expect(arrival.step(1, false, show)).toBe(true);
    expect(show).toHaveBeenLastCalledWith(1);
});

it.each([false, true])("changes floors only behind closed doors (reduced motion %s)", (instant) => {
    const frames: number[] = [];
    const change = jest.fn(() => expect(frames.at(-1)).toBe(0));
    const ride = new ElevatorRide(change);
    const show = (open: number) => frames.push(open);
    for (let step = 0; step < 20; step++) {
        if (ride.step(0.1, instant, show)) break;
    }
    expect(change).toHaveBeenCalledTimes(1);
    expect(frames.filter((open) => open === 0)).toHaveLength(2);
    expect(frames.at(-1)).toBe(1);
    expect(frames.some((open) => open > 0 && open < 1)).toBe(!instant);
});
