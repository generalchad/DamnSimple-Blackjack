import { readCasinoMap } from "../../floor/CasinoMap";
import shapes from "../../floor/__tests__/fixtures/map-shapes.json";
import { addStation, moveStation, stationIn } from "../MapEdits";
import { DraftStore, MapDraft, MapSession } from "../MapSession";
import { writeCasinoMap } from "../MapWriter";
import { splitSide } from "../RoomEdits";

const MAP = readCasinoMap(shapes);
const FILE = { text: writeCasinoMap(MAP), tag: "first" };
const TABLE = { kind: "station", id: "blackjack-1" } as const;

class MemoryDrafts implements DraftStore {
    constructor(public draft: MapDraft | null = null) {}
    read(): MapDraft | null {
        return this.draft;
    }
    write(draft: MapDraft | null): void {
        this.draft = draft;
    }
}

const movedTo = (x: number) => moveStation(MAP, TABLE.id, { x, z: 1 });
const tableX = ({ map }: MapSession) => stationIn(map, TABLE)?.x;

function open(drafts = new MemoryDrafts(), file = FILE) {
    return { session: new MapSession(file, drafts), drafts };
}

describe("editing a map", () => {
    it("undoes and redoes a change, and says which", () => {
        const { session } = open();
        expect([session.undoLabel, session.redoLabel, session.isUnsaved]).toEqual([null, null, false]);
        session.change("Move table", movedTo(1));
        expect([tableX(session), session.undoLabel, session.isUnsaved]).toEqual([1, "Move table", true]);
        session.undo();
        expect([tableX(session), session.redoLabel, session.isUnsaved]).toEqual([0, "Move table", false]);
        session.redo();
        expect(tableX(session)).toBe(1);
    });

    it("stays put when there is nothing left to undo or redo", () => {
        const { session } = open();
        session.undo();
        session.redo();
        expect(tableX(session)).toBe(0);
    });

    it("forgets what was undone once something else changes", () => {
        const { session } = open();
        session.change("One", movedTo(1));
        session.undo();
        session.change("Two", movedTo(2));
        expect(session.redoLabel).toBeNull();
        session.undo();
        expect(tableX(session)).toBe(0);
    });

    it("undoes a run of nudges at once, but not one from before something else was chosen", () => {
        const { session } = open();
        session.select(TABLE);
        session.change("Nudge", movedTo(0.1), "nudge");
        session.change("Nudge", movedTo(0.2), "nudge");
        session.select(null);
        session.change("Nudge", movedTo(0.3), "nudge");
        session.change("Nudge", movedTo(0.4), "nudge");
        session.undo();
        expect(tableX(session)).toBe(0.2);
        session.undo();
        expect(tableX(session)).toBe(0);
    });

    it("shows a drag without making it a change until it ends", () => {
        const { session, drafts } = open();
        session.tryOut(movedTo(2));
        expect([tableX(session), session.undoLabel, session.isUnsaved, drafts.draft]).toEqual([2, null, false, null]);
        session.tryOut(null);
        expect(tableX(session)).toBe(0);
    });

    it("does not count a drag that ends where it began", () => {
        const { session } = open();
        session.change("Move table", movedTo(0));
        expect(session.undoLabel).toBeNull();
    });

    it("lets go of a part that is no longer there", () => {
        const { session } = open();
        session.select(TABLE);
        session.change("Remove", { ...MAP, stations: [] });
        expect(session.selection).toBeNull();
    });

    it("tells its listeners about every change", () => {
        const { session } = open();
        let calls = 0;
        session.onChange(() => calls++);
        session.select(TABLE);
        session.select({ ...TABLE });
        session.change("Move table", movedTo(1));
        session.undo();
        expect(calls).toBe(3);
    });

    it("refuses a file that is not a map", () => {
        expect(() => open(undefined, { text: '{ "version": 2 }', tag: "x" })).toThrow("The casino map is broken");
    });
});

describe("saving a map", () => {
    it("keeps a draft until the work is saved", () => {
        const { session, drafts } = open();
        session.change("Move table", movedTo(1));
        expect(drafts.draft).toEqual({ text: session.text, tag: "first" });
        session.markSaved(session.text, "second");
        expect([session.isUnsaved, session.fileTag, drafts.draft]).toEqual([false, "second", null]);
    });

    it("keeps what changed while a save was on its way", () => {
        const { session, drafts } = open();
        session.change("Move table", movedTo(1));
        const sent = session.text;
        session.change("Move table", movedTo(2));
        session.markSaved(sent, "second");
        expect([session.isUnsaved, drafts.draft?.tag]).toEqual([true, "second"]);
    });

    it("counts going back past a save as unsaved", () => {
        const { session } = open();
        session.change("Move table", movedTo(1));
        session.markSaved(session.text, "second");
        session.undo();
        expect(session.isUnsaved).toBe(true);
    });

    it("brings back a draft after a crash, and can undo it to get the file", () => {
        const draft = { text: writeCasinoMap(movedTo(1)), tag: "first" };
        const { session } = open(new MemoryDrafts(draft));
        expect([session.isRestored, tableX(session), session.isUnsaved]).toEqual([true, 1, true]);
        session.undo();
        expect([tableX(session), session.isUnsaved]).toEqual([0, false]);
    });

    it("remembers which file a draft began from, so that a newer one is not replaced unasked", () => {
        const draft = { text: writeCasinoMap(movedTo(1)), tag: "first" };
        const newer = { text: writeCasinoMap(movedTo(3)), tag: "second" };
        const { session } = open(new MemoryDrafts(draft), newer);
        expect(session.fileTag).toBe("first");
        session.useFile(newer);
        expect([tableX(session), session.isUnsaved, session.fileTag]).toEqual([3, false, "second"]);
        session.undo();
        expect(tableX(session)).toBe(1);
    });

    it.each([
        ["the same as the file", FILE.text],
        ["cut short", FILE.text.slice(0, 40)],
        ["from a newer game", FILE.text.replace('"version": 2', '"version": 99')],
    ])("opens the file when the draft is %s", (_what, text) => {
        const { session } = open(new MemoryDrafts({ text, tag: "older" }));
        expect([session.isRestored, session.isUnsaved, session.fileTag]).toEqual([false, false, "first"]);
    });
});

describe("choosing after a change", () => {
    const side = { kind: "side", id: MAP.rooms[0].id, index: 1 } as const;

    it("goes to what the change says", () => {
        const { session } = open();
        expect(session.apply("Add table", addStation(MAP, "blackjack", { x: 0, z: 0 }))).toBe(true);
        expect(session.selection).toEqual({ kind: "station", id: session.map.stations.at(-1)?.id });
        expect(session.apply("Nothing", null)).toBe(false);
        expect(session.undoLabel).toBe("Add table");
    });

    it("lets go of a side when undo changes how many there are, because its number may mean another", () => {
        const { session } = open();
        session.apply("Split", { map: splitSide(MAP, side.id, side.index), selection: side });
        expect(session.selection).toEqual(side);
        session.undo();
        expect(session.selection).toBeNull();
    });
});
