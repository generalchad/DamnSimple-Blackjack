import { RandomInt } from "../../../../core/RandomInt";
import { CLASSIC_SLOT, SlotMachine, SlotSymbol, VIDEO_SLOT } from "../SlotMachines";
import { evaluateStops, spin, SpinResult } from "../SlotSpin";

const MACHINES = [CLASSIC_SLOT, VIDEO_SLOT];
const byName = MACHINES.map((machine) => [machine.name, machine] as const);

/** A machine with the same rules whose reels stop on exactly these rows, given from the top. */
function showing(machine: SlotMachine, rows: string[]): SlotMachine {
    const cells = rows.map((row) => row.split(" ") as SlotSymbol[]);
    return { ...machine, reels: machine.reels.map((_, reel) => cells.map((row) => row[reel])) };
}

function result(machine: SlotMachine, rows: string[], stakeChips = 1): SpinResult {
    const fixed = showing(machine, rows);
    return evaluateStops(
        fixed,
        stakeChips,
        fixed.reels.map(() => 0),
    );
}

/** Shows a line's symbols on the classic machine's only line. */
const classic = (line: string, stakeChips = 1): SpinResult =>
    result(CLASSIC_SLOT, ["blank blank blank", line, "blank blank blank"], stakeChips);

/** Shows symbols on the video machine's middle row, over rows that pay nothing on any line. */
const video = (line: string, stakeChips = 1): SpinResult =>
    evaluateOnly(
        0,
        result(VIDEO_SLOT, ["blank blank blank blank blank", line, "blank blank blank blank blank"], stakeChips),
    );

/** Keeps one line's win, because lines that share cells can pay for the same symbols. */
function evaluateOnly(line: number, spun: SpinResult): SpinResult {
    const lineWins = spun.lineWins.filter((win) => win.line === line);
    return { ...spun, lineWins, payoutCents: lineWins.reduce((sum, win) => sum + win.payoutCents, 0) };
}

function seededRandomInt(seed: number): RandomInt {
    let state = seed;
    return (maxExclusive) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * maxExclusive);
    };
}

/** How often each symbol, or anything else, turns up on one row of a reel. */
function chances(reel: readonly SlotSymbol[]): Map<SlotSymbol, number> {
    const found = new Map<SlotSymbol, number>();
    reel.forEach((symbol) => found.set(symbol, (found.get(symbol) ?? 0) + 1 / reel.length));
    return found;
}

/**
 * The exact share of all bets one machine pays back. Every row of a reel is equally likely to show
 * any stop, so each line returns the same, and one line stands for all of them.
 */
function exactReturn(machine: SlotMachine): number {
    const reels = machine.reels.map(chances);
    const oneLine: SlotMachine = { ...machine, rows: 1, lines: [machine.reels.map(() => 0)], scatter: null };
    let lineReturn = 0;
    const visit = (symbols: SlotSymbol[], chance: number): void => {
        if (symbols.length === reels.length) {
            const single = { ...oneLine, reels: symbols.map((symbol) => [symbol]) };
            const stops = symbols.map(() => 0);
            lineReturn += (chance * evaluateStops(single, 1, stops).payoutCents) / 100;
            return;
        }
        reels[symbols.length].forEach((share, symbol) => visit([...symbols, symbol], chance * share));
    };
    visit([], 1);

    let scatterChances = [1];
    for (const reel of machine.reels) {
        const next = Array.from({ length: scatterChances.length + machine.rows }, () => 0);
        reel.forEach((_, stop) => {
            const shown = Array.from({ length: machine.rows }, (_row, row) => reel[(stop + row) % reel.length]);
            const count = shown.filter((symbol) => symbol === machine.scatter?.symbol).length;
            scatterChances.forEach((chance, before) => {
                next[before + count] += chance / reel.length;
            });
        });
        scatterChances = next;
    }
    const scatterReturn = scatterChances.reduce(
        (sum, chance, count) => sum + chance * (machine.scatter?.pays[count] ?? 0),
        0,
    );
    return lineReturn + scatterReturn;
}

describe.each(byName)("%s", (_name, machine) => {
    it("pays back between 94% and 96% of all bets, worked out exactly", () => {
        const share = exactReturn(machine);
        expect(share).toBeGreaterThanOrEqual(0.94);
        expect(share).toBeLessThanOrEqual(0.96);
    });

    it("has lines and symbols that fit its reels", () => {
        for (const line of machine.lines) {
            expect(line).toHaveLength(machine.reels.length);
            expect(line.every((row) => row >= 0 && row < machine.rows)).toBe(true);
        }
        expect(new Set(machine.lines.map(String)).size).toBe(machine.lines.length);
        const used = new Set(machine.reels.flat());
        const paying = [...machine.lineWins.flatMap(({ accepts }) => accepts), machine.scatter?.symbol ?? "blank"];
        expect([...used].filter((symbol) => symbol !== "blank" && !paying.includes(symbol))).toEqual([]);
        expect(paying.filter((symbol) => !used.has(symbol))).toEqual([]);
    });

    it("can land every win in its pay table on its own reels", () => {
        for (const { accepts, pays } of machine.lineWins) {
            const longest = Math.max(...Object.keys(pays).map(Number));
            const reachable = machine.reels.slice(0, longest).every((reel) => reel.some((s) => accepts.includes(s)));
            expect(reachable).toBe(true);
        }
    });

    it("pays whole cents at every stake, in proportion to it", () => {
        const stops = machine.reels.map((reel) => reel.indexOf("cherry"));
        const topRow = { ...machine, lines: machine.lines.map(() => machine.reels.map(() => 0)) };
        const one = evaluateStops(topRow, 1, stops).payoutCents;
        expect(one).toBeGreaterThan(0);
        for (let stake = 1; stake <= machine.mostStakeChips; stake++) {
            const { payoutCents } = evaluateStops(topRow, stake, stops);
            expect(Number.isSafeInteger(payoutCents)).toBe(true);
            expect(payoutCents).toBe(one * stake);
        }
    });

    it("refuses stakes it does not offer and stops it does not have", () => {
        const stops = machine.reels.map(() => 0);
        for (const stake of [0, -1, 501, 1.5, Number.NaN]) {
            expect(() => evaluateStops(machine, stake, stops)).toThrow(/does not take a stake/);
        }
        for (const bad of [-1, machine.reels[0].length, 0.5, Number.NaN]) {
            expect(() => evaluateStops(machine, 1, [bad, ...stops.slice(1)])).toThrow(/has no stops/);
        }
        expect(() => evaluateStops(machine, 1, stops.slice(1))).toThrow(/has no stops/);
        expect(() => evaluateStops(machine, 1, [...stops, 0])).toThrow(/has no stops/);
    });

    it("draws one stop per reel and gives the same result when replayed", () => {
        const asked: number[] = [];
        const spun = spin(machine, 5, (max) => {
            asked.push(max);
            return max - 1;
        });
        expect(asked).toEqual(machine.reels.map((reel) => reel.length));
        expect(spun.window.map((reel) => reel[1])).toEqual(machine.reels.map((reel) => reel[0]));
        expect(evaluateStops(machine, 5, spun.stops)).toEqual(spun);
    });
});

describe("simulated spins", () => {
    it.each([
        ["Lucky Atom", CLASSIC_SLOT, 0.06],
        ["Starlight", VIDEO_SLOT, 0.04],
    ])("agree with the exact return of %s", (_name, machine, tolerance) => {
        const randomInt = seededRandomInt(20261222);
        const spins = 200_000;
        let paid = 0;
        for (let i = 0; i < spins; i++) {
            paid += spin(machine, 1, randomInt).payoutCents;
        }
        expect(Math.abs(paid / (spins * 100) - exactReturn(machine))).toBeLessThan(tolerance);
    });
});

describe("Lucky Atom pay table", () => {
    it.each([
        ["atom atom atom", "atom", 1000],
        ["rocket rocket rocket", "rocket", 100],
        ["bar3 bar3 bar3", "bar3", 50],
        ["bar2 bar2 bar2", "bar2", 20],
        ["bar1 bar1 bar1", "bar1", 10],
        ["bar1 bar3 bar2", "anyBar", 3],
        ["cherry cherry cherry", "cherry", 15],
        ["cherry cherry rocket", "cherry", 5],
        ["cherry blank cherry", "cherry", 2],
        ["rocket atom rocket", "rocket", 100],
        ["atom atom bar1", "bar1", 10],
        ["atom bar1 bar2", "anyBar", 3],
        ["atom atom rocket", "rocket", 100],
    ])("pays %s as %s, %i times the stake", (line, name, multiple) => {
        const spun = classic(line, 5);
        expect(spun.lineWins).toEqual([expect.objectContaining({ line: 0, name, payoutCents: multiple * 500 })]);
        expect(spun.payoutCents).toBe(multiple * 500);
    });

    it.each([
        "blank blank blank",
        "rocket rocket blank",
        "blank cherry cherry",
        "atom cherry cherry",
        "bar1 rocket bar1",
    ])("pays nothing for %s", (line) => {
        expect(classic(line)).toMatchObject({ lineWins: [], payoutCents: 0 });
    });

    it("ignores wins off its only line", () => {
        const rows = ["rocket rocket rocket", "blank blank blank", "atom atom atom"];
        expect(result(CLASSIC_SLOT, rows).payoutCents).toBe(0);
    });
});

describe("Starlight pay table", () => {
    const wins = VIDEO_SLOT.lineWins.flatMap(({ name, pays }) =>
        Object.entries(pays).map(([count, multiple]) => [Number(count), name, multiple] as const),
    );

    it.each(wins)("pays %i of %s, %i times the line stake, also with a wild", (count, name, multiple) => {
        const natural = Array.from({ length: 5 }, (_, reel) => (reel < count ? name : "blank"));
        const withWild = natural.map((symbol, reel) => (reel === 1 ? "atom" : symbol));
        for (const line of [natural, withWild]) {
            const spun = video(line.join(" "), 1);
            expect(spun.lineWins).toEqual([{ line: 0, name, count, payoutCents: multiple * 5 }]);
        }
    });

    it("pays only runs that start on the first reel", () => {
        expect(video("blank rocket rocket rocket rocket").payoutCents).toBe(0);
        expect(video("rocket blank rocket rocket rocket").payoutCents).toBe(0);
        expect(video("rocket rocket blank rocket rocket").payoutCents).toBe(0);
    });

    it("lets three wilds complete the symbol that leads them", () => {
        expect(video("cherry atom atom atom cherry").lineWins).toEqual([
            { line: 0, name: "cherry", count: 5, payoutCents: 75 * 5 },
        ]);
    });

    it("pays every line it crosses", () => {
        const spun = result(VIDEO_SLOT, Array(3).fill("plum plum plum plum plum"), 1);
        expect(spun.lineWins.map(({ line }) => line)).toEqual(VIDEO_SLOT.lines.map((_, line) => line));
        expect(spun.payoutCents).toBe(20 * 100 * 5);
    });

    it.each([
        [2, 0],
        [3, 2],
        [4, 10],
        [5, 100],
    ])("pays %i starbursts anywhere %i times the whole stake", (count, multiple) => {
        const row = (rowIndex: number): string =>
            Array.from({ length: 5 }, (_, reel) =>
                reel < count && reel % 3 === rowIndex ? "starburst" : "blank",
            ).join(" ");
        const spun = result(VIDEO_SLOT, [row(0), row(1), row(2)], 5);
        expect(spun).toMatchObject({
            lineWins: [],
            scatterCount: count,
            scatterPayoutCents: multiple * 500,
            payoutCents: multiple * 500,
        });
    });

    it("adds a scatter win to line wins, and never lets a wild stand in for one", () => {
        const spun = result(VIDEO_SLOT, [
            "starburst blank starburst blank starburst",
            "plum plum atom blank blank",
            "blank blank blank blank blank",
        ]);
        expect(spun.scatterCount).toBe(3);
        expect(spun.payoutCents).toBe(200 + spun.lineWins.reduce((sum, win) => sum + win.payoutCents, 0));
        expect(spun.lineWins).toContainEqual({ line: 0, name: "plum", count: 3, payoutCents: 50 });
        expect(video("blank atom atom atom blank").scatterCount).toBe(0);
    });

    it("never crowds two starbursts into one reel's window", () => {
        for (const reel of VIDEO_SLOT.reels) {
            for (let stop = 0; stop < reel.length; stop++) {
                const shown = [0, 1, 2].map((row) => reel[(stop + row) % reel.length]);
                expect(shown.filter((symbol) => symbol === "starburst").length).toBeLessThanOrEqual(1);
            }
        }
    });
});
