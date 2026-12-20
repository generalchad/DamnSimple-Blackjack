import { WELCOME_SIGN } from "../WelcomeSignLayout";

/** Bulbs round a dialog. A fixed count needs no measuring: the spacing stretches with the dialog. */
const BULB_COUNT = 22 * WELCOME_SIGN.marquee.phases;
const TRACK = `<rect class="marquee-track" width="100%" height="100%" rx="17" pathLength="${BULB_COUNT}"/>`;

/**
 * Puts a chasing bulb border on an HTML dialog. The bulbs and the chase are styled in
 * `index.html`, because the loading sign needs them before this bundle has arrived.
 */
export function attachMarqueeFrame(dialog: HTMLElement): void {
    const unlit = ["marquee-socket", "marquee-glass", "marquee-glint"]
        .map((layer) => `<g class="${layer}">${TRACK}</g>`)
        .join("");
    const lit = Array.from(
        { length: WELCOME_SIGN.marquee.phases },
        (_, phase) => `<svg class="marquee-lit" style="--phase: ${phase}">${TRACK}</svg>`,
    ).join("");

    const frame = document.createElement("div");
    frame.className = "marquee-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.innerHTML = `<svg>${unlit}</svg>${lit}`;
    dialog.classList.add("marquee-dialog");
    dialog.appendChild(frame);
}
