/** How a hand that holds something sways, by up to `reach` each way. It never quite repeats itself. */
export function swayAt(seconds: number, reach: number): { readonly right: number; readonly up: number } {
    return {
        right: reach * (0.7 * Math.sin(seconds * 1.7) + 0.3 * Math.sin(seconds * 4.1 + 1)),
        up: reach * (0.7 * Math.sin(seconds * 2.3 + 0.6) + 0.3 * Math.sin(seconds * 3.7)),
    };
}
