import { CASINO_FLOOR } from "../../../casino/floor/FloorLayout";
import { KeyValueStorage, StorageBackend } from "../../../core/storage/KeyValueStorage";
import { Logger } from "../../../utils/Logger";
import { SeatMemory } from "../SeatMemory";

const { stations } = CASINO_FLOOR;
const station = stations.find(({ gameId }) => gameId === "blackjack")!;

function memoryOver(saved: Map<string, string>): SeatMemory {
    const backend: StorageBackend = {
        getItem: (key) => saved.get(key) ?? null,
        setItem: (key, value) => void saved.set(key, value),
        removeItem: (key) => void saved.delete(key),
    };
    return new SeatMemory(new KeyValueStorage("test_", () => backend), stations);
}

describe("SeatMemory", () => {
    it.each(["solo", "online"] as const)("finds a %s seat again after a reload, until the player stands up", (mode) => {
        const saved = new Map<string, string>();
        expect(memoryOver(saved).recall()).toBeNull();
        memoryOver(saved).remember({ station, mode });
        expect(memoryOver(saved).recall()).toEqual({ station, mode });
        memoryOver(saved).forget();
        expect(memoryOver(saved).recall()).toBeNull();
    });

    it.each([
        ["a table that has gone", '{"stationId":"blackjack-99","mode":"solo"}'],
        ["an unknown mode", `{"stationId":"${station.id}","mode":"party"}`],
        ["no seat at all", "null"],
        ["broken text", "{"],
    ])("ignores %s", (_what, text) => {
        expect(memoryOver(new Map([["test_seat", text]])).recall()).toBeNull();
    });

    it("carries on when the browser refuses storage", () => {
        const warn = jest.spyOn(Logger, "warn").mockImplementation(() => undefined);
        const refuse = (): never => {
            throw new Error("refused");
        };
        const memory = new SeatMemory(new KeyValueStorage("test_", refuse), stations);
        expect(() => memory.remember({ station, mode: "solo" })).not.toThrow();
        expect(() => memory.forget()).not.toThrow();
        expect(memory.recall()).toBeNull();
        expect(warn).toHaveBeenCalledTimes(3);
        warn.mockRestore();
    });
});
