import type { SlotMachine, SlotSymbol } from "../../games/slots/rules/SlotMachines";

/** One win as the glass shows it. */
export interface PayEntry {
    readonly symbols: readonly SlotSymbol[];
    /** What each number of symbols pays, the most first. A single one needs no number beside it. */
    readonly pays: ReadonlyArray<{ readonly count: number; readonly multiple: number }>;
}

/** Everything that the machine pays, for the glass above its reels. With few reels, each win shows its own symbols. */
export function payEntries({ lineWins, scatter, reels }: SlotMachine): PayEntry[] {
    const paysOf = (pays: Readonly<Record<number, number>>) =>
        Object.entries(pays)
            .map(([count, multiple]) => ({ count: Number(count), multiple }))
            .sort((a, b) => b.count - a.count);
    const showsAll = reels.length <= 3;
    return [
        ...lineWins.flatMap(({ accepts, pays }): PayEntry[] => {
            const own = accepts.filter((symbol, index) => index === 0 || symbol !== wildOf(lineWins));
            if (!showsAll) {
                return [{ symbols: [accepts[0]], pays: paysOf(pays) }];
            }
            return paysOf(pays).map((pay) => ({
                symbols: Array.from({ length: pay.count }, (_, index) => own[index % own.length]),
                pays: [pay],
            }));
        }),
        ...(scatter === null ? [] : [{ symbols: [scatter.symbol], pays: paysOf(scatter.pays) }]),
    ];
}

/** The symbol that counts as any other, if there is one: the one that the most wins accept. */
export function wildOf(lineWins: SlotMachine["lineWins"]): SlotSymbol | null {
    const accepted = lineWins.flatMap(({ accepts }) => accepts);
    const timesOf = (symbol: SlotSymbol): number => accepted.filter((other) => other === symbol).length;
    const most = accepted.reduce((best, symbol) => (timesOf(symbol) > timesOf(best) ? symbol : best), accepted[0]);
    return timesOf(most) > 2 ? most : null;
}

/** What else a player has to know, in the small print under the wins. */
export function payGlassNote({ lines, lineWins, scatter }: SlotMachine): string {
    const isOneLine = lines.length === 1;
    const wild = wildOf(lineWins);
    const except = lineWins.filter(({ accepts }) => wild !== null && !accepts.includes(wild)).map(({ name }) => name);
    return [
        isOneLine ? "Middle line pays, times your bet" : `${lines.length} lines, times your bet per line`,
        ...(wild === null ? [] : [`${wild} is wild${except.length > 0 ? `, but not for ${except.join(" or ")}` : ""}`]),
        ...(scatter === null ? [] : [`${scatter.symbol} pays anywhere, times your whole bet`]),
    ]
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join("  •  ");
}
