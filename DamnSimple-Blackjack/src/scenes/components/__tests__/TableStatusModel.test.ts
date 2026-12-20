import { TABLE_STATUS_CANVAS_WIDTH } from "../TableStatusArc";
import {
    TABLE_STATUS_TONES,
    TABLE_STATUS_TYPOGRAPHY,
    TableStatusFadeController,
    TableStatusSurfaceEffects,
    TableStatusTone,
    computeTableStatusTypography,
} from "../TableStatusModel";

function seededRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (1664525 * state + 1013904223) >>> 0;
        return state / 0xffffffff;
    };
}

describe("TableStatusModel", () => {
    it("defines all seven status tones with 3D pop-out bursts restricted to win and blackjack", () => {
        const expectedTones: TableStatusTone[] = ["neutral", "turn", "insurance", "win", "blackjack", "loss", "bust"];
        expect(Object.keys(TABLE_STATUS_TONES).sort()).toEqual([...expectedTones].sort());
        expect(TABLE_STATUS_TONES.win.popOutBurst).toBe("win");
        expect(TABLE_STATUS_TONES.blackjack.popOutBurst).toBe("blackjack");
        for (const tone of ["neutral", "turn", "insurance", "loss", "bust"] as const) {
            expect(TABLE_STATUS_TONES[tone].popOutBurst).toBe("none");
        }
    });

    it("sizes short labels at the base font and scales long online messages within safe UV bounds", () => {
        const short = computeTableStatusTypography("Your Turn", TABLE_STATUS_CANVAS_WIDTH);
        expect(short.fontSize).toBe(TABLE_STATUS_TYPOGRAPHY.baseFontSize);
        expect(short.uMin).toBeGreaterThanOrEqual(TABLE_STATUS_TYPOGRAPHY.minUMargin);
        expect(short.uMax).toBeLessThanOrEqual(1 - TABLE_STATUS_TYPOGRAPHY.minUMargin);

        const long = computeTableStatusTypography("Bet placed — waiting for table... · 15s", TABLE_STATUS_CANVAS_WIDTH);
        expect(long.fontSize).toBeLessThan(TABLE_STATUS_TYPOGRAPHY.baseFontSize);
        expect(long.fontSize).toBeGreaterThanOrEqual(TABLE_STATUS_TYPOGRAPHY.minFontSize);
        expect(long.uMin).toBeGreaterThanOrEqual(TABLE_STATUS_TYPOGRAPHY.minUMargin);
        expect(long.uMax).toBeLessThanOrEqual(1 - TABLE_STATUS_TYPOGRAPHY.minUMargin);
    });

    describe("TableStatusFadeController", () => {
        it("fades in from idle and emits enteredStatus once", () => {
            const fade = new TableStatusFadeController();
            const target = { text: "Your Turn", tone: "turn" as const, transitionKey: "turn:Your Turn" };
            fade.setTarget(target);

            const firstStep = fade.step(50, false);
            expect(firstStep.changed).toBe(true);
            expect(firstStep.enteredStatus).toEqual(target);
            expect(fade.getDisplayedAlpha()).toBeGreaterThan(0);

            const secondStep = fade.step(300, false);
            expect(secondStep.enteredStatus).toBeNull();
            expect(fade.getPhase()).toBe("visible");
            expect(fade.getDisplayedAlpha()).toBe(1);
        });

        it("updates text in place without re-fading when transitionKey matches", () => {
            const fade = new TableStatusFadeController();
            fade.setTarget({ text: "Betting · 15s", tone: "neutral", transitionKey: "neutral:Betting" });
            fade.step(300, false);
            expect(fade.getPhase()).toBe("visible");

            fade.setTarget({ text: "Betting · 14s", tone: "neutral", transitionKey: "neutral:Betting" });
            expect(fade.getActive().text).toBe("Betting · 14s");
            expect(fade.getPhase()).toBe("visible");
            expect(fade.getDisplayedAlpha()).toBe(1);
            expect(fade.step(16, false).enteredStatus).toBeNull();
        });

        it("fades out the old message before switching and fading in the new one", () => {
            const fade = new TableStatusFadeController();
            fade.setTarget({ text: "Your Turn", tone: "turn", transitionKey: "turn:Your Turn" });
            fade.step(300, false);

            const win = { text: "You Win!", tone: "win" as const, transitionKey: "win:You Win!" };
            fade.setTarget(win);
            expect(fade.getPhase()).toBe("fading_out");
            expect(fade.getActive().text).toBe("Your Turn");

            const switched = fade.step(200, false);
            expect(switched.enteredStatus).toEqual(win);
            expect(fade.getActive()).toEqual(win);
            expect(fade.getPhase()).toBe("fading_in");

            fade.step(300, false);
            expect(fade.getPhase()).toBe("visible");
            expect(fade.getDisplayedAlpha()).toBe(1);
        });

        it("fades cleanly back to idle when cleared to empty text", () => {
            const fade = new TableStatusFadeController();
            fade.setTarget({ text: "Bust!", tone: "bust", transitionKey: "bust:Bust!" });
            fade.step(300, false);

            fade.setTarget({ text: "", tone: "neutral", transitionKey: "" });
            fade.step(200, true);
            expect(fade.getPhase()).toBe("idle");
            expect(fade.getDisplayedAlpha()).toBe(0);
        });
    });

    describe("TableStatusSurfaceEffects", () => {
        it("produces zero particles or sweeps when off or reduced motion is enabled", () => {
            const offEffects = new TableStatusSurfaceEffects(seededRng(1));
            offEffects.setConfig("off", false);
            offEffects.triggerForTone("blackjack", 0.2, 0.8);
            expect(offEffects.hasActiveEffects()).toBe(false);

            const reducedMotion = new TableStatusSurfaceEffects(seededRng(1));
            reducedMotion.setConfig("full", true);
            reducedMotion.triggerForTone("blackjack", 0.2, 0.8);
            expect(reducedMotion.hasActiveEffects()).toBe(false);
        });

        it("scales particle density down at reduced quality compared to full quality", () => {
            const full = new TableStatusSurfaceEffects(seededRng(42));
            full.setConfig("full", false);
            full.triggerForTone("blackjack", 0.2, 0.8);

            const reduced = new TableStatusSurfaceEffects(seededRng(42));
            reduced.setConfig("reduced", false);
            reduced.triggerForTone("blackjack", 0.2, 0.8);

            expect(full.getParticles().length).toBeGreaterThan(reduced.getParticles().length);
            expect(reduced.getParticles().length).toBeGreaterThan(0);
            expect(full.getSweeps().length).toBeGreaterThan(0);
        });

        it("dissipates bust embers back to idle", () => {
            const effects = new TableStatusSurfaceEffects(seededRng(7));
            effects.setConfig("full", false);
            effects.triggerForTone("bust", 0.3, 0.7);
            expect(effects.getParticles().length).toBeGreaterThan(0);

            for (let i = 0; i < 20; i++) {
                effects.step(100, "bust", true, 0.3, 0.7);
            }
            expect(effects.hasActiveEffects()).toBe(false);
        });
    });
});
