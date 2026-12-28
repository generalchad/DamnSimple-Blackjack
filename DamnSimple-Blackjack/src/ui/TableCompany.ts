import type { OnlineTableView } from "../games/SharedBetSession";

/** Someone with a seat at the table. */
export interface TableMate {
    /** Counted from 1. */
    readonly number: number;
    readonly isMe: boolean;
    readonly state: "betting" | "ready" | "away";
    readonly hasDice: boolean;
}

/** Who is at an online table and what it waits for, as its players read it. */
export interface TableCompany {
    readonly mates: readonly TableMate[];
    readonly secondsLeft: number | null;
    /** Whether the one who has the dice has picked them up. */
    readonly areDiceHeld: boolean;
}

export function companyOf({ seats, thrower, msLeft }: OnlineTableView, seatId: string): TableCompany {
    return {
        mates: seats.map(({ seatIndex, seatId: id, status, isReady }) => ({
            number: seatIndex + 1,
            isMe: id === seatId,
            state: status !== "occupied" ? "away" : isReady ? "ready" : "betting",
            hasDice: id === thrower?.seatId,
        })),
        secondsLeft: msLeft === null ? null : Math.ceil(msLeft / 1000),
        areDiceHeld: thrower?.isHolding ?? false,
    };
}

export function nameOfMate({ number, isMe }: Pick<TableMate, "number" | "isMe">): string {
    return isMe ? "You" : `Seat ${number}`;
}

export function diceHolderIn({ mates }: TableCompany): TableMate | null {
    return mates.find(({ hasDice }) => hasDice) ?? null;
}

/** Whether this player has said that they are ready. */
export function amReady({ mates }: TableCompany): boolean {
    return mates.some(({ isMe, state }) => isMe && state === "ready");
}

/** The others that the round waits for, such as "Seat 3" or "2 players". Null when it waits for nobody else. */
export function describeWait({ mates }: TableCompany): string | null {
    const slow = mates.filter(({ isMe, state }) => !isMe && state === "betting");
    return slow.length === 0 ? null : slow.length === 1 ? nameOfMate(slow[0]) : `${slow.length} players`;
}

/** Adds how long the table still waits, if it does. */
export function withTimeLeft(text: string, company: TableCompany | null): string {
    const seconds = company?.secondsLeft ?? null;
    return seconds === null ? text : `${text} · ${seconds}s`;
}
