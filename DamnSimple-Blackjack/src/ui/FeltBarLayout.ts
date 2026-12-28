import type { BarControl } from "./ButtonBarLayout";

/** The row of controls under a table with betting spots: four chips, the bets, and the buttons. */
export const FELT_BAR = {
    controls: [
        { id: "chip0", width: 1 },
        { id: "chip1", width: 1 },
        { id: "chip2", width: 1 },
        { id: "chip3", width: 1 },
        { id: "bet", width: 2.1 },
        { id: "clear", width: 2.2 },
        { id: "play", width: 2.4 },
        { id: "rules", width: 1.5 },
        { id: "leave", width: 1.5 },
    ] satisfies readonly BarControl<string>[],
    /** How many of them stay in the upper row when the screen needs two. */
    firstRow: 5,
} as const;
