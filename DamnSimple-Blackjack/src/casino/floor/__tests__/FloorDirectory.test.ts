import { CASINO_FLOOR } from "../CasinoFloor";
import { findGame, listStations } from "../FloorDirectory";

const rooms = listStations(CASINO_FLOOR);
const entries = rooms.flatMap((room) => room.entries);

describe("listStations", () => {
    it("lists every station once, in the room it stands in", () => {
        expect(entries.map(({ station }) => station.id).sort()).toEqual(
            CASINO_FLOOR.stations.map(({ id }) => id).sort(),
        );
        for (const { name, entries: inRoom } of rooms) {
            const { id } = CASINO_FLOOR.rooms.find((room) => room.name === name)!;
            inRoom.forEach(({ station }) => expect(station.roomId).toBe(id));
        }
    });

    it("leaves out rooms with nothing to go to", () => {
        expect(rooms.map(({ name }) => name)).not.toContain("Entrance");
    });

    it("gives every station a name of its own, and a number only if there are more like it", () => {
        const names = entries.map(({ name }) => name);
        expect(new Set(names).size).toBe(names.length);
        expect(names).toEqual(
            expect.arrayContaining(["Concierge", "Baccarat", "Blackjack, Table 2", "Lucky Atom, Machine 4"]),
        );
    });
});

describe("findGame", () => {
    it("finds the first station of a game", () => {
        expect(findGame(CASINO_FLOOR, "blackjack")?.id).toBe("blackjack-1");
        expect(findGame(CASINO_FLOOR, "concierge")?.id).toBe("concierge");
    });

    it("finds nothing for a game that the casino does not have", () => {
        expect(findGame(CASINO_FLOOR, "whist")).toBeNull();
        expect(findGame(CASINO_FLOOR, "")).toBeNull();
        expect(findGame(CASINO_FLOOR, null)).toBeNull();
    });
});
