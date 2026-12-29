import type { FlatVector } from "../../casino/motion/FlatSurface";
import type { PoolCall } from "../../games/pool/rules/PoolState";
import type { PoolTable } from "../../games/pool/rules/PoolTable";

/** What a player has said so far about the shot they are going to play. */
export interface CallDraft {
    readonly ball: number | null;
    readonly pocket: number | null;
}

const NOTHING: CallDraft = { ball: null, pocket: null };

/** The pocket that lies closest to a ball's way. */
export function pocketAhead({ surface: { pockets } }: PoolTable, from: FlatVector, way: FlatVector): number {
    const straightness = pockets.map(({ position }) => {
        const [x, z] = [position.x - from.x, position.z - from.z];
        return (x * way.x + z * way.z) / (Math.hypot(x, z) * Math.hypot(way.x, way.z));
    });
    return straightness.indexOf(Math.max(...straightness));
}

/**
 * The call for the next shot. It follows the player's aim, so that a plain pot needs no words, until the player names
 * a ball or a pocket.
 */
export class ShotCall {
    private chosen = NOTHING;
    private aimed = NOTHING;

    public clear(): void {
        this.chosen = this.aimed = NOTHING;
    }

    /** @param callable The balls that may be called. With only one, there is nothing to choose. */
    public read(callable: readonly number[]): CallDraft {
        const { chosen, aimed } = this;
        const ball = callable.length === 1 ? callable[0] : (chosen.ball ?? aimed.ball);
        return { ball, pocket: chosen.pocket ?? (aimed.ball === ball ? aimed.pocket : null) };
    }

    /** The call as the rules take it, or null while a part of it is missing. */
    public complete(callable: readonly number[]): PoolCall | null {
        const { ball, pocket } = this.read(callable);
        return ball === null || pocket === null ? null : { ball, pocket };
    }

    public chooseBall(ball: number): void {
        this.chosen = { ball, pocket: null };
    }

    /** Names a pocket. A player who has not named a ball yet gets the first one, so that buttons alone make a call. */
    public choosePocket(pocket: number, callable: readonly number[]): void {
        this.chosen = { ball: this.read(callable).ball ?? callable[0] ?? null, pocket };
    }

    /** Hears which ball the player aims at, and where it would go. An aim at nothing useful changes nothing. */
    public followAim(aim: PoolCall): void {
        this.aimed = aim;
    }
}
