import { AMERICAN_TABLE } from "../../../games/pool/rules/PoolTable";
import { pocketAhead, ShotCall } from "../ShotCall";

const CALLABLE = [3, 4, 9];

it("finds the pocket that a ball is on its way to", () => {
    expect(pocketAhead(AMERICAN_TABLE, { x: 1, z: 0.4 }, { x: 1, z: 0.9 })).toBe(5);
    expect(pocketAhead(AMERICAN_TABLE, { x: 0.05, z: -0.3 }, { x: 0, z: -1 })).toBe(1);
    // Straight at an end cushion, where no pocket lies ahead.
    expect(pocketAhead(AMERICAN_TABLE, { x: 1.1, z: 0.2 }, { x: 1, z: 0 })).toBe(5);
});

it("follows the aim until the player names a ball or a pocket", () => {
    const call = new ShotCall();
    expect(call.complete(CALLABLE)).toBeNull();
    call.followAim({ ball: 3, pocket: 5 });
    expect(call.complete(CALLABLE)).toEqual({ ball: 3, pocket: 5 });
    call.choosePocket(1, CALLABLE);
    call.followAim({ ball: 4, pocket: 2 });
    expect(call.complete(CALLABLE)).toEqual({ ball: 3, pocket: 1 });
    call.chooseBall(9);
    expect(call.read(CALLABLE)).toEqual({ ball: 9, pocket: null });
    call.clear();
    expect(call.read(CALLABLE)).toEqual({ ball: null, pocket: null });
});

it("lets a player who never names a ball call one with a pocket alone", () => {
    const call = new ShotCall();
    call.choosePocket(2, CALLABLE);
    expect(call.complete(CALLABLE)).toEqual({ ball: 3, pocket: 2 });
});

it("needs only a pocket when one ball is left to call", () => {
    const call = new ShotCall();
    expect(call.read([8])).toEqual({ ball: 8, pocket: null });
    call.choosePocket(4, [8]);
    expect(call.complete([8])).toEqual({ ball: 8, pocket: 4 });
});
