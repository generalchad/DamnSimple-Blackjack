import { totalChips } from "../../core/SharedBets";
import { CasinoWalletStorage } from "../../core/storage/CasinoWalletStorage";
import { SoloBaccaratSession } from "../baccarat/SoloBaccaratSession";
import { DEFAULT_CRAPS_RULES } from "../craps/rules/CrapsRules";
import { CrapsRoll, CrapsSession, lastRollOf } from "../craps/CrapsRoll";
import type { CrapsBets } from "../craps/rules/CrapsBets";
import { CRAPS_ENGINE } from "../craps/rules/CrapsEngine";
import { SoloSharedBetSession } from "../SoloSharedBetSession";

const FUNDS_KEY = "damnSimpleBlackjack_funds";
const CRAPS_KEY = "dsCasino_round_craps";
const BACCARAT_KEY = "dsCasino_round_baccarat";

/** A page's storage. It can stop writing after a number of writes, as when the page closes. */
class PageStorage {
    public readonly store: Map<string, string>;
    public writesLeft = Infinity;

    constructor(entries: Iterable<[string, string]> = []) {
        this.store = new Map(entries);
    }

    public wallet(): CasinoWalletStorage {
        return new CasinoWalletStorage(() => ({
            getItem: (key) => this.store.get(key) ?? null,
            setItem: (key, value) => {
                if (this.writesLeft-- > 0) {
                    this.store.set(key, value);
                }
            },
            removeItem: (key) => void this.store.delete(key),
        }));
    }
}

/** Dice that fall as told, then on. */
function dice(...faces: number[]): (max: number) => number {
    return () => faces.shift()! - 1;
}

/** Bets and throws. Null if the bets cannot be taken. */
function roll(session: CrapsSession, bets: CrapsBets): CrapsRoll | null {
    return session.placeBets(bets) && session.throwDice({ direction: 0, strength: 3 }) ? lastRollOf(session) : null;
}

function worthOf(session: CrapsSession): number {
    return session.balanceCents + totalChips(session.undecidedBets) * 100;
}

describe("a solo game with bets that last over several rounds", () => {
    let page: PageStorage;
    const open = (...faces: number[]) => new SoloSharedBetSession(CRAPS_ENGINE, page.wallet(), dice(...faces));

    beforeEach(() => {
        page = new PageStorage();
    });

    it("starts from the funds that every game shares, and writes nothing until a roll", () => {
        const session = open();
        expect(session).toMatchObject({ balanceCents: 100_000, bettingFunds: 1000, canThrow: false });
        expect(session.rules).toEqual(DEFAULT_CRAPS_RULES);
        expect(roll(session, { pass: 1001 })).toBeNull();
        expect(roll(session, { pass: 3 })).toBeNull();
        expect(page.store.size).toBe(0);
    });

    it("goes on after a reload with a point set", () => {
        expect(roll(open(2, 4), { pass: 10 })).toEqual({
            dice: [2, 4],
            point: null,
            results: {},
            bets: { pass: 10 },
            staked: { pass: 10 },
        });
        const session = open(3, 3);
        expect(session).toMatchObject({ state: { point: 6 }, balanceCents: 99_000, bettingFunds: 1000 });
        expect(session.undecidedBets).toEqual({ pass: 10 });
        expect(lastRollOf(session)?.dice).toEqual([2, 4]);

        expect(roll(session, { pass: 10, passOdds: 50 })?.results).toEqual({
            pass: { stakeCents: 1_000, payoutCents: 2_000, keptCents: 0 },
            passOdds: { stakeCents: 5_000, payoutCents: 11_000, keptCents: 0 },
        });
        expect(session).toMatchObject({ state: { point: null }, balanceCents: 107_000 });
        expect(open().balanceCents).toBe(107_000);
    });

    it("never costs the player chips when the page closes between two writes", () => {
        let seed = 5;
        const randomInt = (max: number) => (seed = (seed * 48_271) % 2_147_483_647) % max;
        const wishes = [
            { pass: 25 },
            { dontPass: 10, field: 5 },
            { "place-6": 12 },
            { come: 20 },
            { "place-8": 30 },
            {},
        ];
        let saved: [string, string][] = [[FUNDS_KEY, "1000"]];
        for (let turn = 0; turn < 600; turn++) {
            const rollOn = (writesLeft: number) => {
                page = new PageStorage(saved);
                page.writesLeft = writesLeft;
                const session = new SoloSharedBetSession(CRAPS_ENGINE, page.wallet(), dice(...faces));
                const before = worthOf(session);
                if (roll(session, { ...session.undecidedBets, ...wishes[turn % wishes.length] }) === null) {
                    roll(session, session.undecidedBets);
                }
                return { before, after: worthOf(session) };
            };
            const faces = [1 + randomInt(6), 1 + randomInt(6)];
            const { before, after } = rollOn(1);
            expect(worthOf(open())).toBeGreaterThanOrEqual(Math.min(before, after));
            rollOn(Infinity);
            expect(worthOf(open())).toBe(after);
            saved = [...page.store];
        }
    });

    it("gives back the stakes of a save that cannot be right, once", () => {
        page.store.set(FUNDS_KEY, "50");
        page.store.set(
            CRAPS_KEY,
            JSON.stringify({ point: 7, bets: { solo: { pass: 10, field: 5 } }, lastRound: null }),
        );
        expect(open()).toMatchObject({ balanceCents: 6_500, undecidedBets: {}, state: { point: null } });
        expect(open().balanceCents).toBe(6_500);
    });

    it("takes bets, and gives them back, before a roll, and saves each change", () => {
        const session = open(2, 4);
        expect(session.placeBets({ pass: 10, field: 5 })).toBe(true);
        expect(session).toMatchObject({ balanceCents: 98_500, bettingFunds: 1000, betsToPlayOut: {} });
        expect(open()).toMatchObject({ balanceCents: 98_500, undecidedBets: { pass: 10, field: 5 } });

        expect(session.placeBets({ pass: 10 })).toBe(true);
        expect(open().balanceCents).toBe(99_000);
        expect(session.placeBets({ pass: 1001 })).toBe(false);
        expect(session.undecidedBets).toEqual({ pass: 10 });

        roll(session, session.undecidedBets);
        expect(session.betsToPlayOut).toEqual({ pass: 10 });
        expect(session.placeBets({})).toBe(false);
        expect(open().undecidedBets).toEqual({ pass: 10 });
    });

    it("is not out of funds while chips are on the table", () => {
        page.store.set(FUNDS_KEY, "10");
        const session = open(2, 4, 5, 2);
        roll(session, { pass: 10 });
        expect(session).toMatchObject({ balanceCents: 0, bettingFunds: 10, isOutOfFunds: false });
        roll(session, { pass: 10 });
        expect(session).toMatchObject({ balanceCents: 0, isOutOfFunds: true });
        session.resetSoloFunds();
        expect(session).toMatchObject({ balanceCents: 100_000, isOutOfFunds: false });
    });

    it("changes rules only while no bet is undecided, and keeps them with the table", () => {
        const british = { ...DEFAULT_CRAPS_RULES, barred: "two", oddsLimit: "100x" } as const;
        const session = open(6, 6, 2, 2);
        expect(session.changeRules(british)).toBe(true);
        expect(roll(session, { dontPass: 10 })?.results.dontPass?.payoutCents).toBe(2_000);
        roll(session, { dontPass: 10 });
        expect(session.changeRules(DEFAULT_CRAPS_RULES)).toBe(false);

        // The floor tells players the rules of a table before they sit down at it.
        expect(page.wallet().loadRules("craps")).toEqual(british);
        expect(page.wallet().loadRules("baccarat")).toBeNull();

        const reloaded = open(3, 1, 1, 6);
        expect(reloaded.rules).toEqual(british);
        expect(roll(reloaded, { dontPass: 10, dontPassOdds: 2000 })).toBeNull();
        expect(roll(reloaded, { dontPass: 10 })?.results.dontPass?.payoutCents).toBe(0);
        expect(reloaded.changeRules(DEFAULT_CRAPS_RULES)).toBe(true);
        expect(lastRollOf(reloaded)).toBeNull();
        expect(JSON.parse(page.store.get(CRAPS_KEY)!)).toEqual({ point: null, bets: {}, lastRound: null });
    });
});

describe("Baccarat on the shared session", () => {
    it("keeps the save it has always had, and adds rules only when they are not the standard ones", () => {
        const page = new PageStorage();
        let draws = 0;
        const session = new SoloBaccaratSession(page.wallet(), (max) => (draws++ * 7919 + 3) % max);
        const saved = () => JSON.parse(page.store.get(BACCARAT_KEY)!) as object;
        session.deal({ banker: 100 });
        expect(Object.keys(saved())).toEqual(["shoe", "winners", "bets", "lastRound"]);

        expect(session.changeRules({ bankerPays: "half-on-six" })).toBe(true);
        expect(session.lastRound).toBeNull();
        expect(saved()).toMatchObject({ rules: { bankerPays: "half-on-six" }, lastRound: null });
        while (session.deal({ banker: 10, player: 10 })!.results.banker!.payoutCents !== 2_000) {
            expect(session.winners.length).toBeLessThan(70);
        }
        const reloaded = new SoloBaccaratSession(page.wallet(), () => 0);
        expect(reloaded).toMatchObject({ rules: { bankerPays: "half-on-six" }, lastRound: session.lastRound });
    });
});
