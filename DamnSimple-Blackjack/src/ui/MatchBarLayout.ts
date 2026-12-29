import type { BarControl } from "./ButtonBarLayout";

/** The row of controls under a board: four small buttons for fine moves, the big one, and the rest. */
export const MATCH_BAR = {
    controls: [
        { id: "left", width: 1 },
        { id: "right", width: 1 },
        { id: "down", width: 1 },
        { id: "up", width: 1 },
        { id: "main", width: 2.6 },
        { id: "extra", width: 2.4 },
        { id: "players", width: 1.9 },
        { id: "rules", width: 1.5 },
        { id: "leave", width: 1.5 },
    ] satisfies readonly BarControl<string>[],
    /** How many of them stay in the upper row when the screen needs two. */
    firstRow: 5,
} as const;
