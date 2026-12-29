import type { MatchLevel } from "../core/Match";
import type { MatchChoice, MatchSnapshot } from "../multiplayer/MatchProtocol";
import { injectStyles } from "./factories/DialogStyles";
import { createButton, createElement, ModalDialog } from "./factories/ModalDialog";
import { nameOfSeat } from "./MatchMessages";

const MATCH_CSS = `
    .match-dialog p { margin: 0 0 14px; font-size: 16px; }
    .match-seat {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        min-height: 44px; margin-bottom: 10px; font-size: 16px;
    }
    .match-seat select {
        min-width: 170px; min-height: 44px; padding: 8px 12px; border: 2px solid var(--bj-border);
        border-radius: var(--bj-control-radius); background-color: var(--bj-page); color: var(--bj-text);
        font: 16px var(--bj-font); color-scheme: dark;
    }
    .match-seat select:focus-visible, .match-dialog button:focus-visible {
        outline: 2px solid var(--bj-accent); outline-offset: 2px;
    }
    .match-dialog button {
        display: block; width: 100%; min-height: 44px; margin-top: 10px; padding: 10px 16px;
        border: 2px solid var(--bj-border); border-radius: var(--bj-control-radius);
        background-color: var(--bj-raised); font-size: 16px; cursor: pointer;
    }
    .match-dialog button:hover { background-color: var(--bj-hover); }
`;

const COMPUTER_CHOICES: readonly { readonly level: MatchLevel | null; readonly name: string }[] = [
    { level: null, name: "Open for a player" },
    { level: "easy", name: "Easy computer" },
    { level: "hard", name: "Hard computer" },
];

export interface PlayersDialogOptions {
    readonly table: MatchSnapshot;
    readonly ownSeatId: string;
    readonly isSolo: boolean;
    /** Whether the player may change who has the free seats. */
    readonly canChange: boolean;
    readonly fewestPlayers: number;
    readonly onSeatComputer: (seatIndex: number, level: MatchLevel | null) => void;
    /** Clears the match away, or null if there is none to clear. */
    readonly onStartOver: (() => void) | null;
    readonly onClose: () => void;
}

/** Shows who plays, and lets the first player at the table give free seats to the computer. */
export function openPlayers(options: PlayersDialogOptions): ModalDialog {
    const { table, ownSeatId, isSolo, canChange, fewestPlayers, onSeatComputer, onStartOver, onClose } = options;
    injectStyles("match-dialog-styles", MATCH_CSS);
    const content = createElement("div", "match-dialog");
    for (let seatIndex = 0; seatIndex < table.maxSeats; seatIndex++) {
        const seat = table.seats.find((taken) => taken.seatIndex === seatIndex);
        const isPerson = seat !== undefined && seat.status !== "empty" && seat.computer === null;
        const row = createElement("label", "match-seat");
        row.append(
            createElement("span", "", isPerson ? nameOfSeat(seat, table.seats, ownSeatId) : `Seat ${seatIndex + 1}`),
        );
        if (isPerson || !canChange) {
            const state = !isPerson
                ? (COMPUTER_CHOICES.find(({ level }) => level === (seat?.computer ?? null))?.name ?? "")
                : seat.status === "disconnected"
                  ? "Lost connection"
                  : seat.isReady
                    ? "Ready"
                    : "At the table";
            row.append(createElement("span", "", state));
        } else {
            const select = document.createElement("select");
            // Alone, the player needs somebody to play against, and nobody else can come.
            const choices = COMPUTER_CHOICES.filter(
                ({ level }) => !isSolo || level !== null || seatIndex >= fewestPlayers,
            );
            select.append(
                ...choices.map(({ level, name }) =>
                    createElement("option", "", isSolo && level === null ? "Nobody" : name),
                ),
            );
            select.selectedIndex = choices.findIndex(({ level }) => level === (seat?.computer ?? null));
            select.addEventListener("change", () => onSeatComputer(seatIndex, choices[select.selectedIndex].level));
            row.append(select);
        }
        content.append(row);
    }
    if (!canChange && !isSolo && table.phase !== "Playing") {
        content.append(createElement("p", "", "The first player at the table chooses the rules and the computers."));
    }
    const dialog = new ModalDialog({
        title: "Players",
        closeLabel: "Close the players",
        widthPx: 460,
        content,
        isCloseKey: ({ key }) => key.toLowerCase() === "p",
        onClose,
    });
    if (onStartOver !== null) {
        content.append(
            createButton("", "Start Over", () => {
                dialog.close();
                onStartOver();
            }),
        );
    }
    return dialog;
}

/** Asks what to do about somebody who has been away too long. Closing it waits longer. */
export function openAbsence(name: string, onChoose: (choice: MatchChoice) => void): ModalDialog {
    injectStyles("match-dialog-styles", MATCH_CSS);
    const content = createElement("div", "match-dialog");
    content.append(createElement("p", "", `${name} has been away for a while. They can come back at any time.`));
    let choice: MatchChoice = "wait";
    const offer = (picked: MatchChoice, label: string): HTMLElement =>
        createButton("", label, () => {
            choice = picked;
            dialog.close();
        });
    content.append(
        offer("wait", "Keep Waiting"),
        offer("computer", "Let the Computer Play for Them"),
        offer("end", "End the Match, With No Loser"),
    );
    const dialog: ModalDialog = new ModalDialog({
        title: "Keep Waiting?",
        closeLabel: "Keep waiting",
        widthPx: 460,
        content,
        isCloseKey: () => false,
        onClose: () => onChoose(choice),
    });
    return dialog;
}
