import type { Toss } from "../../core/dice/Toss";
import type { ChipBets } from "../../core/SharedBets";
import { addChip, CrapsSpot, removeChip } from "../../games/craps/BetSlip";
import { lastRollOf } from "../../games/craps/CrapsRoll";
import type { CrapsBets } from "../../games/craps/rules/CrapsBets";
import { CRAPS_ENGINE } from "../../games/craps/rules/CrapsEngine";
import type { CrapsRules } from "../../games/craps/rules/CrapsRules";
import type { CrapsState } from "../../games/craps/rules/CrapsTableEngine";
import { SimulatedTable, STARTING_CENTS } from "../../multiplayer/__tests__/simulatedTable";
import { CRAPS_TABLE_GAME } from "../../multiplayer/CrapsTableGame";
import { OnlineSharedBetSession } from "../OnlineSharedBetSession";
import { Browser, ServedTable } from "./servedTable";

const TOSS: Toss = { direction: -2, strength: 5 };

/** The faces that the dice will show, two for each throw. */
let faces: number[];
let randomInt: (max: number) => number;
let served: ServedTable<CrapsState, CrapsRules>;

type Session = OnlineSharedBetSession<CrapsBets, CrapsState, CrapsRules>;
type Player = Browser & { readonly session: Session };

async function sit(guestId: string): Promise<Player> {
    const browser = await served.open(
        guestId,
        (client, timers) => new OnlineSharedBetSession(CRAPS_ENGINE, client, timers),
    );
    return browser as Player;
}

/** What the server has, for comparing with what a player sees. */
function onServer({ guestId }: Player) {
    const { table } = served;
    const bets = table.table.state.bets[table.seatIdOf(guestId) ?? "none"] ?? {};
    return { undecidedBets: bets, balanceCents: table.balanceOf(guestId) };
}

function betMessages(player: Player): Record<string, unknown>[] {
    return player.takeSent().filter(({ type }) => type === "place_bets");
}

beforeEach(() => {
    faces = [];
    randomInt = () => (faces.shift() as number) - 1;
    served = new ServedTable(new SimulatedTable(CRAPS_TABLE_GAME, (max) => randomInt(max)));
});

describe("a seat at an online table", () => {
    it("is an empty table without funds until the server answers", async () => {
        const ann = await sit("ann");
        expect(ann.heard).toEqual(["restore"]);
        expect(ann.session).toMatchObject({ balanceCents: STARTING_CENTS, canBet: true, canThrow: false });
        expect(ann.session.online).toMatchObject({ connection: "connected", phase: "Betting", msLeft: 15_000 });

        const early = new OnlineSharedBetSession(CRAPS_ENGINE, new Browser("bob", served.timers, sessionOf).client);
        expect(early).toMatchObject({ balanceCents: 0, canBet: false, canThrow: false, undecidedBets: {} });
        expect(early.placeBets({ pass: 10 })).toBe(false);
        expect(early.throwDice(TOSS)).toBe(false);
    });

    it("shows a bet at once, and keeps it when the server agrees", async () => {
        const { session, client } = await sit("ann");
        const bets = { pass: 10 };
        expect(session.placeBets(bets)).toBe(true);
        expect(session).toMatchObject({ balanceCents: STARTING_CENTS - 1_000, bettingFunds: 1000 });
        expect(session.undecidedBets).toBe(bets);

        served.deliver();
        expect(client.isRequestInFlight()).toBe(false);
        expect(session.undecidedBets).toEqual(bets);
        expect(session.balanceCents).toBe(STARTING_CENTS - 1_000);
        expect(served.table.stakeOf("ann")).toBe(1_000);
    });

    it("gathers quick taps into few messages, and ends with the last one", async () => {
        const ann = await sit("ann");
        for (let chips = 5; chips <= 100; chips += 5) {
            expect(ann.session.placeBets({ pass: chips })).toBe(true);
        }
        expect(betMessages(ann)).toMatchObject([{ bets: { pass: 5 } }]);

        const bob = await sit("bob");
        bob.session.placeBets({ field: 5 });
        served.deliver();
        bob.session.placeBets({ field: 10 });
        bob.session.placeBets({ field: 15 });
        expect(betMessages(bob)).toEqual([]);
        served.wait(250);
        expect(onServer(bob).undecidedBets).toEqual({ field: 15 });
    });

    it("refuses at once what the rules or the player's funds do not allow", async () => {
        const ann = await sit("ann");
        expect(ann.session.placeBets({ pass: 1001 })).toBe(false);
        expect(ann.session.placeBets({ come: 5 })).toBe(false);
        expect(ann.session.placeBets({ pass: 3 })).toBe(false);
        expect(ann.takeSent()).toEqual([]);
    });

    it("puts bets back to what the table has when they come too late", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        ann.session.placeBets({ pass: 10 });
        served.deliver();
        bob.session.pressReady();
        served.wait(1_000);
        ann.session.pressReady();
        served.deliverRequests();
        // The table has closed betting, and this browser does not know yet.
        served.table.tick();
        expect(ann.session.placeBets({ pass: 10, field: 5 })).toBe(true);
        served.deliver();
        expect(ann.session.undecidedBets).toEqual({ pass: 10 });
        expect(ann.session.balanceCents).toBe(STARTING_CENTS - 1_000);
        expect(ann.heard).toEqual(["restore", "refuse Betting is not open right now."]);
    });

    it("keeps a bet that is made just as the time to bet starts again", async () => {
        const ann = await sit("ann");
        served.timers.runFor(15_000);
        served.table.wait(15_000);
        expect(ann.session.placeBets({ pass: 10 })).toBe(true);
        served.deliver();
        served.wait(500);
        expect(onServer(ann).undecidedBets).toEqual({ pass: 10 });
        expect(ann.session.undecidedBets).toEqual({ pass: 10 });
        expect(ann.heard).toEqual(["restore"]);
    });
});

describe("throwing the dice online", () => {
    it("takes one throw from a player who is alone, as at a table in the page", async () => {
        const ann = await sit("ann");
        expect(ann.session.canThrow).toBe(false);
        ann.session.placeBets({ pass: 10 });
        expect(ann.session.canThrow).toBe(true);
        faces = [2, 4];
        expect(ann.session.throwDice(TOSS)).toBe(true);
        expect(ann.session.throwDice(TOSS)).toBe(false);
        served.wait(100);
        expect(ann.heard).toEqual(["restore", "round -2,5 by 0"]);
        expect(lastRollOf(ann.session)).toMatchObject({ dice: [2, 4], point: null, staked: { pass: 10 } });
        expect(ann.session.state.point).toBe(6);

        // The next throw does not wait for the time in which the others would watch.
        faces = [3, 3];
        expect(ann.session.throwDice(TOSS)).toBe(true);
        served.wait(100);
        expect(ann.session).toMatchObject({ balanceCents: STARTING_CENTS + 1_000, undecidedBets: {} });
        expect(onServer(ann).balanceCents).toBe(STARTING_CENTS + 1_000);
    });

    it("waits for the others, and then for the player's turn", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        ann.session.placeBets({ pass: 10 });
        bob.session.placeBets({ dontPass: 20 });
        served.deliver();
        expect([ann.session.canThrow, bob.session.canThrow]).toEqual([false, false]);

        ann.session.pressReady();
        bob.session.pressReady();
        served.wait(100);
        expect(ann.session.online).toMatchObject({ phase: "Throwing", msLeft: 10_000 });
        expect([ann.session.canThrow, bob.session.canThrow]).toEqual([true, false]);
        expect(ann.session.canBet).toBe(false);

        ann.session.pickUpDice();
        served.deliver();
        expect(bob.session.online.thrower).toEqual({ seatId: ann.session.seatId, isHolding: true });
        faces = [6, 5];
        expect(ann.session.throwDice(TOSS)).toBe(true);
        served.deliver();
        expect(bob.heard).toEqual(["restore", "round -2,5 by 0"]);
        expect(bob.session.balanceCents).toBe(STARTING_CENTS - 2_000);
        expect(ann.session.balanceCents).toBe(STARTING_CENTS + 1_000);
    });

    it("lets the shooter throw at once when everyone else is ready", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        faces = [2, 4];
        ann.session.placeBets({ pass: 10 });
        ann.session.pressReady();
        bob.session.pressReady();
        served.wait(100);
        ann.session.throwDice(TOSS);
        served.deliver();
        expect(ann.session.canThrow).toBe(false);
        bob.session.pressReady();
        served.deliver();
        expect(ann.session.canThrow).toBe(true);
        expect(bob.session.canThrow).toBe(false);
    });

    it("sends the last bets before it says that the player is ready", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        bob.session.pressReady();
        ann.session.placeBets({ pass: 5 });
        ann.session.placeBets({ pass: 25 });
        ann.session.pressReady();
        served.wait(100);
        expect(served.table.snapshot.phase).toBe("Throwing");
        expect(onServer(ann).undecidedBets).toEqual({ pass: 25 });
        expect(ann.heard).toEqual(["restore"]);
    });

    it("gives the dice back when somebody sits down during the throw", async () => {
        const ann = await sit("ann");
        ann.session.placeBets({ pass: 10 });
        served.deliver();
        ann.session.throwDice(TOSS);
        served.table.sit("bob");
        served.deliver();
        served.wait(200);
        expect(ann.heard).toEqual(["restore", "refuse Somebody sat down, so the dice wait for their bets."]);
        expect(ann.session.canThrow).toBe(false);
        expect(served.table.snapshot.phase).toBe("Betting");
    });

    it("shows dice that were thrown for a player who took too long", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        ann.session.placeBets({ pass: 10 });
        ann.session.pressReady();
        bob.session.pressReady();
        faces = [2, 4];
        served.wait(10_200);
        expect(ann.heard).toEqual(["restore", "round by 0"]);
        expect(bob.heard).toEqual(["restore", "round by 0"]);
    });

    it("tells of a roll only once the next bets are open, so that nobody still seems ready", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        ann.session.placeBets({ pass: 10 });
        bob.session.pressReady();
        served.wait(100);
        const seen: unknown[] = [];
        const look = (): void => {
            const { online, state, canBet } = bob.session;
            seen.push([online.phase, state.point, canBet, online.seats.map(({ isReady }) => isReady)]);
        };
        bob.session.listen({ onChange: look, onRound: look, onRestore: look, onRefuse: look });
        faces = [2, 4];
        ann.session.throwDice(TOSS);
        served.wait(100);
        expect(seen).toContainEqual(["Betting", 6, true, [false, false]]);
        expect(seen).not.toContainEqual(expect.arrayContaining(["Throwing", 6]));
    });
});

describe("a connection that drops", () => {
    it("keeps bets the server had not heard of, and finds the table as it is now", async () => {
        const ann = await sit("ann");
        ann.session.placeBets({ pass: 10 });
        served.deliver();
        ann.session.placeBets({ pass: 10, field: 5 });
        served.table.drop("ann");
        ann.drop();
        expect(ann.session.canBet).toBe(false);
        expect(ann.session.undecidedBets).toEqual({ pass: 10, field: 5 });

        served.wait(1_000);
        await ann.openSocket();
        served.deliver();
        served.wait(300);
        expect(onServer(ann).undecidedBets).toEqual({ pass: 10, field: 5 });
        expect(ann.heard).toEqual(["restore", "restore"]);
    });

    it("shows a round that was played while the player was away", async () => {
        const [ann, bob] = [await sit("ann"), await sit("bob")];
        ann.session.placeBets({ pass: 10 });
        bob.session.placeBets({ pass: 10 });
        ann.session.pressReady();
        bob.session.pressReady();
        served.wait(100);
        served.table.drop("ann");
        ann.drop();
        faces = [5, 6];
        served.table.wait(10_100);
        served.timers.runFor(1_000);
        await ann.openSocket();
        served.deliver();
        expect(ann.heard).toEqual(["restore", "restore"]);
        expect(lastRollOf(ann.session)).toMatchObject({ dice: [5, 6], staked: { pass: 10 } });
        expect(ann.session).toMatchObject({ balanceCents: STARTING_CENTS + 1_000, undecidedBets: {}, canBet: true });
    });

    it("gives thrown dice back, for the player to throw again", async () => {
        const ann = await sit("ann");
        ann.session.placeBets({ pass: 10 });
        served.deliver();
        ann.session.throwDice(TOSS);
        served.table.drop("ann");
        ann.drop();
        expect(ann.heard).toEqual(["restore", "refuse null"]);
        served.timers.runFor(1_000);
        await ann.openSocket();
        served.wait(300);
        // The browser sent its last message again, so betting is closed and the dice are waiting.
        expect(ann.session).toMatchObject({ undecidedBets: { pass: 10 }, canBet: false, canThrow: true });
        faces = [1, 1];
        expect(ann.session.throwDice(TOSS)).toBe(true);
        served.wait(100);
        expect(ann.session).toMatchObject({ undecidedBets: {}, balanceCents: STARTING_CENTS - 1_000 });
        expect(onServer(ann).balanceCents).toBe(STARTING_CENTS - 1_000);
    });
});

describe("any play at all", () => {
    it("leaves every player with exactly the bets and chips that the server has", async () => {
        let seed = 11;
        const next = (max: number): number => (seed = (seed * 48_271) % 2_147_483_647) % max;
        randomInt = next;
        const players = [await sit("ann"), await sit("bob"), await sit("cat")];
        const spots: CrapsSpot[] = ["pass", "dontPass", "come", "field", "place-6", "come-6", "place-8", "anySeven"];
        for (let step = 0; step < 3_000; step += 1) {
            const player = players[next(players.length)];
            const { session } = player;
            const spot = spots[next(spots.length)];
            const { point } = session.state;
            const slip =
                next(4) > 0
                    ? addChip(session.undecidedBets, spot, 5, {
                          point,
                          rules: session.rules,
                          funds: session.bettingFunds,
                      })
                    : removeChip(session.undecidedBets, spot, 5, point);
            switch (next(6)) {
                case 0:
                    session.pressReady();
                    break;
                case 1:
                    session.throwDice({ direction: 0, strength: 1 + next(5) });
                    break;
                case 2:
                    served.wait(next(400));
                    break;
                case 3:
                    if (next(12) === 0 && player.isSeated) {
                        served.table.drop(player.guestId);
                        player.drop();
                        served.wait(1_050);
                        for (const { openSocket } of players.filter(({ isSeated }) => !isSeated)) {
                            await openSocket();
                        }
                    }
                    break;
                default:
                    if ("bets" in slip) {
                        session.placeBets(slip.bets);
                    }
            }
            if (step % 40 === 0) {
                served.wait(1_000);
                for (const one of players.filter(({ isSeated }) => isSeated)) {
                    const { undecidedBets, balanceCents } = one.session;
                    expect({ undecidedBets, balanceCents }).toEqual(onServer(one));
                }
            }
        }
        const rounds = players[0].heard.filter((heard) => heard.startsWith("round")).length;
        expect(rounds).toBeGreaterThan(25);
    });
});

function sessionOf(...[client, timers]: Parameters<Parameters<typeof served.open>[1]>): Session {
    return new OnlineSharedBetSession<ChipBets, CrapsState, CrapsRules>(
        CRAPS_ENGINE as never,
        client,
        timers,
    ) as unknown as Session;
}
