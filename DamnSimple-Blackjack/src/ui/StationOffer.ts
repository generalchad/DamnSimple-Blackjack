/** Stands where Sit Down would, at a station with nothing to play yet. */
export const COMING_SOON = "Coming Soon";

/** What the station in front of a player is, and what it offers them. An action that is missing is not on offer. */
export interface StationOffer {
    readonly name: string;
    readonly description: string;
    readonly actionLabel?: string;
    readonly onSitDown?: () => void;
    readonly onJoinOnline?: (() => void) | undefined;
    readonly onShowRules?: (() => void) | undefined;
}

/** What a screen reader says when a player walks up to a station. */
export function describeOffer({
    name,
    description,
    actionLabel,
    onSitDown,
    onJoinOnline,
    onShowRules,
}: StationOffer): string {
    const keys: string[] = [];
    if (onSitDown !== undefined) {
        keys.push("Enter to " + (actionLabel ?? "Sit Down").toLowerCase());
    }
    if (onJoinOnline !== undefined) {
        keys.push("J to join an open table");
    }
    if (onShowRules !== undefined) {
        keys.push("R for the rules");
    }
    const parts = onSitDown === undefined ? [`${name}. ${COMING_SOON}.`] : [`${name}.`];
    parts.push(description);
    if (keys.length > 0) {
        parts.push(`Press ${listChoices(keys)}.`);
    }
    return parts.join(" ");
}

function listChoices(choices: readonly string[]): string {
    const last = choices[choices.length - 1];
    const others = choices.slice(0, -1);
    return others.length === 0 ? last : `${others.join(", ")} or ${last}`;
}
