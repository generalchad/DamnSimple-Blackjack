/** What the station in front of a player offers them. An action that is missing is not on offer. */
export interface StationOffer {
    readonly name: string;
    readonly onSitDown?: () => void;
    readonly onJoinOnline?: (() => void) | undefined;
}

/** What a screen reader says when a player walks up to a station. */
export function describeOffer({ name, onSitDown, onJoinOnline }: StationOffer): string {
    if (onSitDown === undefined) {
        return `${name}. Opening soon.`;
    }
    return `${name}. Press Enter to sit down${onJoinOnline === undefined ? "" : ", or J to join an open table"}.`;
}
