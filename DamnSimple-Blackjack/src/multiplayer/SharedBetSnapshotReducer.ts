import { withSeatBets } from "../core/SharedBets";
import type { SharedBetEvent, SharedBetSnapshot } from "./SharedBetProtocol";

/** What a table looks like after an event. A browser that applies every event sees what a new one is sent. */
export function applySharedBetEvent(snapshot: SharedBetSnapshot, event: SharedBetEvent): SharedBetSnapshot {
    const { seq, serverNowMs } = event;
    return { ...snapshot, seq, serverNowMs, ...changesOf(snapshot, event) };
}

function changesOf(snapshot: SharedBetSnapshot, event: SharedBetEvent): Partial<SharedBetSnapshot> {
    switch (event.type) {
        case "seat_changed": {
            const others = snapshot.seats.filter(({ seatIndex }) => seatIndex !== event.seat.seatIndex);
            const seats = event.seat.status === "empty" ? others : [...others, event.seat];
            return { seats: seats.sort((one, other) => one.seatIndex - other.seatIndex) };
        }
        case "bets_changed": {
            const { state } = snapshot;
            return { state: { ...state, bets: withSeatBets(state.bets, event.seatId, event.bets) } };
        }
        case "stage_changed": {
            const { phase, roundId, phaseDeadlineMs, thrower } = event;
            const seats =
                phase === "Betting" ? snapshot.seats.map((seat) => ({ ...seat, isReady: false })) : snapshot.seats;
            return { phase, roundId, phaseDeadlineMs, thrower, seats };
        }
        case "thrower_changed":
            return { thrower: event.thrower };
        case "round_played":
            return { state: event.state };
    }
}
