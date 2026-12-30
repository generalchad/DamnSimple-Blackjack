/** How long each step of a sign's lights lasts. Slow enough that nothing flashes three times in a second. */
export const SIGN_STEP_MS = 420;

const STEPS_ALL_LIT = 7;
const ROUNDS = 2;

/** The parts of a room's name that light up by themselves. A little word such as "&" goes with the one after it. */
export function signWords(name: string): string[] {
    const words = name.split(/\s+/).filter((word) => word !== "");
    const parts: string[] = [];
    let waiting = "";
    words.forEach((word, index) => {
        const joined = waiting + word;
        if (word.length < 3 && index < words.length - 1) {
            waiting = `${joined} `;
        } else {
            parts.push(joined);
            waiting = "";
        }
    });
    return parts;
}

/** Which words are lit: all for a while, then one after the other, twice. A single word blinks instead. */
export function litWords(step: number, count: number): boolean[] {
    const turns = Math.max(count, 2);
    const turn = (step % (STEPS_ALL_LIT + turns * ROUNDS)) - STEPS_ALL_LIT;
    return Array.from({ length: count }, (_, word) => turn < 0 || turn % turns === turns - count + word);
}
