import { TableStatusParticleMode } from "../../Constants";
import { Theme } from "../../ui/Theme";

export type TableStatusTone = "neutral" | "turn" | "insurance" | "win" | "blackjack" | "loss" | "bust";

export interface TableStatusPresentation {
    readonly text: string;
    readonly tone: TableStatusTone;
    /** Stable identity ignoring 1 Hz countdown ticks so fades and bursts do not re-trigger. */
    readonly transitionKey: string;
}

export type SurfaceEffectKind =
    "none" | "turn_sparkles" | "insurance_wave" | "win_shimmer" | "blackjack_celebration" | "bust_embers";

export type PopOutBurstKind = "none" | "win" | "blackjack";

export interface TableStatusToneStyle {
    readonly text: string;
    readonly glow: string;
    readonly glowBlur: number;
    readonly feltWash: string;
    readonly feltWashAlpha: number;
    readonly starburst: string;
    readonly accentParticles: readonly string[];
    readonly pulseHz: number;
    readonly pulseAmplitude: number;
    readonly surfaceEffect: SurfaceEffectKind;
    readonly popOutBurst: PopOutBurstKind;
}

export const EMPTY_TABLE_STATUS: TableStatusPresentation = {
    text: "",
    tone: "neutral",
    transitionKey: "",
};

export const TABLE_STATUS_TONES: Record<TableStatusTone, TableStatusToneStyle> = {
    neutral: {
        text: Theme.color.text,
        glow: "rgba(230, 198, 122, 0.35)",
        glowBlur: 10,
        feltWash: "rgba(214, 170, 92, 0.14)",
        feltWashAlpha: 0.16,
        starburst: Theme.color.feltPrint,
        accentParticles: [Theme.color.feltPrint],
        pulseHz: 0,
        pulseAmplitude: 0,
        surfaceEffect: "none",
        popOutBurst: "none",
    },
    turn: {
        text: Theme.color.accent,
        glow: Theme.color.glowAccent,
        glowBlur: 18,
        feltWash: "rgba(63, 224, 208, 0.28)",
        feltWashAlpha: 0.34,
        starburst: Theme.color.accent,
        accentParticles: [Theme.color.accent, Theme.color.bulbLit],
        pulseHz: 0.85,
        pulseAmplitude: 0.18,
        surfaceEffect: "turn_sparkles",
        popOutBurst: "none",
    },
    insurance: {
        text: Theme.color.mustard,
        glow: "rgba(233, 180, 60, 0.72)",
        glowBlur: 18,
        feltWash: "rgba(233, 180, 60, 0.28)",
        feltWashAlpha: 0.32,
        starburst: Theme.color.mustard,
        accentParticles: [Theme.color.mustard, Theme.color.bulbLit],
        pulseHz: 1.0,
        pulseAmplitude: 0.22,
        surfaceEffect: "insurance_wave",
        popOutBurst: "none",
    },
    win: {
        text: Theme.color.bulbLit,
        glow: Theme.color.bulbGlow,
        glowBlur: 22,
        feltWash: "rgba(255, 206, 110, 0.34)",
        feltWashAlpha: 0.42,
        starburst: Theme.color.mustard,
        accentParticles: [Theme.color.bulbLit, Theme.color.mustard, Theme.color.brass],
        pulseHz: 1.15,
        pulseAmplitude: 0.16,
        surfaceEffect: "win_shimmer",
        popOutBurst: "win",
    },
    blackjack: {
        text: Theme.color.bulbLit,
        glow: "rgba(255, 206, 110, 0.95)",
        glowBlur: 28,
        feltWash: "rgba(255, 206, 110, 0.42)",
        feltWashAlpha: 0.54,
        starburst: Theme.color.neon,
        accentParticles: [Theme.color.bulbLit, Theme.color.mustard, Theme.color.neon, Theme.color.accent],
        pulseHz: 1.6,
        pulseAmplitude: 0.24,
        surfaceEffect: "blackjack_celebration",
        popOutBurst: "blackjack",
    },
    loss: {
        text: "#F08C92",
        glow: "rgba(232, 80, 91, 0.42)",
        glowBlur: 12,
        feltWash: "rgba(232, 80, 91, 0.16)",
        feltWashAlpha: 0.2,
        starburst: Theme.color.danger,
        accentParticles: [Theme.color.danger],
        pulseHz: 0,
        pulseAmplitude: 0,
        surfaceEffect: "none",
        popOutBurst: "none",
    },
    bust: {
        text: "#FF9CA3",
        glow: "rgba(232, 80, 91, 0.68)",
        glowBlur: 18,
        feltWash: "rgba(232, 80, 91, 0.26)",
        feltWashAlpha: 0.32,
        starburst: Theme.color.danger,
        accentParticles: [Theme.color.danger, Theme.color.signOrange, "#FF9CA3"],
        pulseHz: 0.6,
        pulseAmplitude: 0.12,
        surfaceEffect: "bust_embers",
        popOutBurst: "none",
    },
};

export const TABLE_STATUS_TYPOGRAPHY = {
    baseFontSize: 58,
    minFontSize: 28,
    charWidthFactor: 0.58,
    safeUFraction: 0.72,
    minUMargin: 0.12,
    starburstPaddingU: 0.04,
    starburstRatio: 0.48,
} as const;

export interface TableStatusTypography {
    readonly fontSize: number;
    readonly uMin: number;
    readonly uMax: number;
    readonly starburstSize: number;
}

/** Sizes curved lettering and computes its safe horizontal UV span for flanking ornaments and particles. */
export function computeTableStatusTypography(text: string, canvasWidth: number): TableStatusTypography {
    const trimmed = text.trim();
    const maxTextWidth = canvasWidth * TABLE_STATUS_TYPOGRAPHY.safeUFraction;
    const estimatedAtBase =
        trimmed.length * TABLE_STATUS_TYPOGRAPHY.baseFontSize * TABLE_STATUS_TYPOGRAPHY.charWidthFactor;

    let fontSize: number = TABLE_STATUS_TYPOGRAPHY.baseFontSize;
    if (estimatedAtBase > maxTextWidth && trimmed.length > 0) {
        const fitted = Math.floor(maxTextWidth / (trimmed.length * TABLE_STATUS_TYPOGRAPHY.charWidthFactor));
        fontSize = Math.max(TABLE_STATUS_TYPOGRAPHY.minFontSize, fitted);
    }

    const estimatedWidth = Math.min(maxTextWidth, trimmed.length * fontSize * TABLE_STATUS_TYPOGRAPHY.charWidthFactor);
    const halfSpanU = canvasWidth > 0 ? estimatedWidth / (2 * canvasWidth) : 0;
    const paddedHalfSpanU = Math.min(
        0.5 - TABLE_STATUS_TYPOGRAPHY.minUMargin,
        halfSpanU + TABLE_STATUS_TYPOGRAPHY.starburstPaddingU,
    );
    const uMin = Math.max(TABLE_STATUS_TYPOGRAPHY.minUMargin, 0.5 - paddedHalfSpanU);
    const uMax = Math.min(1 - TABLE_STATUS_TYPOGRAPHY.minUMargin, 0.5 + paddedHalfSpanU);
    const starburstSize = Math.round(fontSize * TABLE_STATUS_TYPOGRAPHY.starburstRatio);

    return { fontSize, uMin, uMax, starburstSize };
}

export type FadePhase = "idle" | "fading_in" | "visible" | "fading_out";

export interface FadeStepResult {
    readonly changed: boolean;
    readonly enteredStatus: TableStatusPresentation | null;
}

const FADE_IN_MS = 220;
const FADE_OUT_MS = 130;
const REDUCED_FADE_IN_MS = 90;
const REDUCED_FADE_OUT_MS = 70;
const SCALE_START = 0.94;

/** Drives smooth fade-out -> switch -> fade-in transitions without re-triggering on countdown ticks. */
export class TableStatusFadeController {
    private active: TableStatusPresentation = EMPTY_TABLE_STATUS;
    private pending: TableStatusPresentation | null = null;
    private phase: FadePhase = "idle";
    private progress = 0;

    public getActive(): TableStatusPresentation {
        return this.active;
    }

    public getPhase(): FadePhase {
        return this.phase;
    }

    public getDisplayedAlpha(): number {
        if (this.phase === "idle") {
            return 0;
        }
        if (this.phase === "visible") {
            return 1;
        }
        if (this.phase === "fading_in") {
            return easeOutCubic(this.progress);
        }
        return 1 - easeInCubic(this.progress);
    }

    public getDisplayedScale(): number {
        if (this.phase === "fading_in") {
            return SCALE_START + (1 - SCALE_START) * easeOutCubic(this.progress);
        }
        if (this.phase === "fading_out") {
            return 1 - (1 - SCALE_START) * 0.5 * easeInCubic(this.progress);
        }
        return 1;
    }

    public isAnimating(): boolean {
        return this.phase === "fading_in" || this.phase === "fading_out";
    }

    /** Queues a new target status. Same `transitionKey` updates text in place with no re-fade. */
    public setTarget(next: TableStatusPresentation): void {
        if (this.pending === null && next.transitionKey === this.active.transitionKey) {
            this.active = next;
            return;
        }
        if (this.pending !== null && next.transitionKey === this.pending.transitionKey) {
            this.pending = next;
            return;
        }

        if (this.phase === "idle" || this.active.text === "") {
            this.pending = null;
            this.active = next;
            if (next.text === "") {
                this.phase = "idle";
                this.progress = 0;
            } else {
                this.phase = "fading_in";
                this.progress = 0;
            }
            return;
        }

        this.pending = next;
        if (this.phase !== "fading_out") {
            const currentAlpha = this.getDisplayedAlpha();
            this.phase = "fading_out";
            this.progress = Math.max(0, Math.min(1, 1 - currentAlpha));
        }
    }

    /** Advances the transition by `deltaMs`, emitting `enteredStatus` once when a new status starts fading in. */
    public step(deltaMs: number, reducedMotion: boolean): FadeStepResult {
        if (this.phase === "idle" || this.phase === "visible") {
            return { changed: false, enteredStatus: null };
        }

        const safeDelta = Math.max(0, deltaMs);
        const duration =
            this.phase === "fading_in"
                ? reducedMotion
                    ? REDUCED_FADE_IN_MS
                    : FADE_IN_MS
                : reducedMotion
                  ? REDUCED_FADE_OUT_MS
                  : FADE_OUT_MS;
        const wasJustStartingFadeIn = this.phase === "fading_in" && this.progress === 0 && this.active.text !== "";
        const nextProgress = Math.min(1, this.progress + safeDelta / duration);
        this.progress = nextProgress;

        let enteredStatus: TableStatusPresentation | null = wasJustStartingFadeIn ? this.active : null;

        if (nextProgress >= 1) {
            if (this.phase === "fading_in") {
                this.phase = "visible";
                this.progress = 1;
            } else {
                const next = this.pending ?? EMPTY_TABLE_STATUS;
                this.pending = null;
                this.active = next;
                if (next.text === "") {
                    this.phase = "idle";
                    this.progress = 0;
                } else {
                    this.phase = "fading_in";
                    this.progress = 0;
                    enteredStatus = next;
                }
            }
        }

        return { changed: true, enteredStatus };
    }
}

export type SurfaceParticleKind = "starburst" | "mote" | "ember";

export interface SurfaceParticle {
    readonly kind: SurfaceParticleKind;
    u: number;
    v: number;
    du: number;
    dv: number;
    ageMs: number;
    readonly lifeMs: number;
    readonly size: number;
    readonly color: string;
    rotation: number;
    readonly spin: number;
    readonly points: number;
}

export interface SurfaceSweep {
    ageMs: number;
    readonly durationMs: number;
    readonly color: string;
    readonly widthU: number;
    readonly direction: 1 | -1;
}

const MAX_SURFACE_PARTICLES = 48;
const MAX_SURFACE_SWEEPS = 4;

/** Simulates 2D felt-surface ("table-as-screen") Googie sparkles, embers, and curved shimmer sweeps. */
export class TableStatusSurfaceEffects {
    private particles: SurfaceParticle[] = [];
    private sweeps: SurfaceSweep[] = [];
    private spawnAccumulatorMs = 0;
    private sweepAccumulatorMs = 0;
    private particleMode: TableStatusParticleMode = "reduced";
    private reducedMotion = false;
    private readonly rng: () => number;

    constructor(rng: () => number = Math.random) {
        this.rng = rng;
    }

    public setConfig(particleMode: TableStatusParticleMode, reducedMotion: boolean): void {
        this.particleMode = particleMode;
        this.reducedMotion = reducedMotion;
        if (this.isDisabled()) {
            this.clear();
        }
    }

    public isDisabled(): boolean {
        return this.reducedMotion || this.particleMode === "off";
    }

    public clear(): void {
        this.particles.length = 0;
        this.sweeps.length = 0;
        this.spawnAccumulatorMs = 0;
        this.sweepAccumulatorMs = 0;
    }

    public getParticles(): readonly SurfaceParticle[] {
        return this.particles;
    }

    public getSweeps(): readonly SurfaceSweep[] {
        return this.sweeps;
    }

    public hasActiveEffects(): boolean {
        return this.particles.length > 0 || this.sweeps.length > 0;
    }

    /** Fires the entry burst/sweep for a newly displayed status tone. */
    public triggerForTone(tone: TableStatusTone, uMin: number, uMax: number): void {
        if (this.isDisabled()) {
            return;
        }
        const style = TABLE_STATUS_TONES[tone];
        const density = this.densityScale();

        switch (style.surfaceEffect) {
            case "none":
                break;
            case "turn_sparkles":
                this.spawnParticles(
                    Math.round(5 * density),
                    "starburst",
                    style.accentParticles,
                    uMin,
                    uMax,
                    0.025,
                    0.14,
                );
                break;
            case "insurance_wave":
                this.pushSweep(Theme.color.mustard, 0.24, 1050, 1);
                break;
            case "win_shimmer":
                this.pushSweep(Theme.color.bulbLit, 0.26, 850, 1);
                this.spawnParticles(
                    Math.round(12 * density),
                    "starburst",
                    style.accentParticles,
                    uMin,
                    uMax,
                    0.06,
                    0.24,
                );
                this.spawnParticles(Math.round(10 * density), "mote", style.accentParticles, uMin, uMax, 0.05, 0.2);
                break;
            case "blackjack_celebration":
                this.pushSweep(Theme.color.bulbLit, 0.28, 720, 1);
                this.pushSweep(Theme.color.neon, 0.22, 920, -1);
                this.spawnParticles(
                    Math.round(18 * density),
                    "starburst",
                    style.accentParticles,
                    uMin,
                    uMax,
                    0.09,
                    0.3,
                );
                this.spawnParticles(Math.round(16 * density), "mote", style.accentParticles, uMin, uMax, 0.08, 0.26);
                break;
            case "bust_embers":
                this.spawnParticles(Math.round(18 * density), "ember", style.accentParticles, uMin, uMax, 0.07, 0.28);
                break;
        }
        this.spawnAccumulatorMs = 0;
        this.sweepAccumulatorMs = 0;
    }

    /** Advances existing 2D effects and emits light ambient sparkles where the tone calls for them. */
    public step(deltaMs: number, tone: TableStatusTone, isVisible: boolean, uMin: number, uMax: number): boolean {
        if (this.isDisabled()) {
            const hadEffects = this.hasActiveEffects();
            if (hadEffects) {
                this.clear();
            }
            return hadEffects;
        }

        const safeDelta = Math.max(0, deltaMs);
        const dtSec = safeDelta / 1000;
        const hadEffects = this.hasActiveEffects();

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.ageMs += safeDelta;
            if (p.ageMs >= p.lifeMs) {
                this.particles.splice(i, 1);
                continue;
            }
            p.u += p.du * dtSec;
            p.v += p.dv * dtSec;
            p.rotation += p.spin * dtSec;
        }

        for (let i = this.sweeps.length - 1; i >= 0; i--) {
            const s = this.sweeps[i];
            s.ageMs += safeDelta;
            if (s.ageMs >= s.durationMs) {
                this.sweeps.splice(i, 1);
            }
        }

        if (isVisible) {
            const style = TABLE_STATUS_TONES[tone];
            const density = this.densityScale();
            if (style.surfaceEffect === "turn_sparkles") {
                this.spawnAccumulatorMs += safeDelta;
                const interval = 420 / density;
                if (this.spawnAccumulatorMs >= interval) {
                    this.spawnAccumulatorMs -= interval;
                    this.spawnParticles(
                        1,
                        this.rng() < 0.65 ? "starburst" : "mote",
                        style.accentParticles,
                        uMin,
                        uMax,
                        0.02,
                        0.12,
                    );
                }
            } else if (style.surfaceEffect === "insurance_wave") {
                this.sweepAccumulatorMs += safeDelta;
                if (this.sweepAccumulatorMs >= 1650) {
                    this.sweepAccumulatorMs = 0;
                    this.pushSweep(Theme.color.mustard, 0.22, 1100, 1);
                }
            } else if (style.surfaceEffect === "win_shimmer" || style.surfaceEffect === "blackjack_celebration") {
                this.spawnAccumulatorMs += safeDelta;
                const baseInterval = style.surfaceEffect === "blackjack_celebration" ? 260 : 480;
                const interval = baseInterval / density;
                if (this.spawnAccumulatorMs >= interval) {
                    this.spawnAccumulatorMs -= interval;
                    this.spawnParticles(
                        1,
                        this.rng() < 0.55 ? "starburst" : "mote",
                        style.accentParticles,
                        uMin,
                        uMax,
                        0.03,
                        0.15,
                    );
                }
            }
        }

        return hadEffects || this.hasActiveEffects();
    }

    private densityScale(): number {
        return this.particleMode === "full" ? 1.0 : 0.55;
    }

    private pushSweep(color: string, widthU: number, durationMs: number, direction: 1 | -1): void {
        if (this.sweeps.length >= MAX_SURFACE_SWEEPS) {
            this.sweeps.shift();
        }
        this.sweeps.push({ ageMs: 0, durationMs, color, widthU, direction });
    }

    private spawnParticles(
        count: number,
        kind: SurfaceParticleKind,
        palette: readonly string[],
        uMin: number,
        uMax: number,
        speedU: number,
        speedV: number,
    ): void {
        const total = Math.max(0, count);
        for (let i = 0; i < total; i++) {
            if (this.particles.length >= MAX_SURFACE_PARTICLES) {
                this.particles.shift();
            }
            const spanU = Math.max(0.05, uMax - uMin);
            const u = uMin + this.rng() * spanU;
            const v = 0.22 + this.rng() * 0.56;
            const du = (this.rng() * 2 - 1) * speedU;
            const dv = kind === "ember" ? -0.1 - this.rng() * speedV : (this.rng() * 2 - 1) * speedV;
            const lifeMs =
                kind === "ember"
                    ? 650 + this.rng() * 450
                    : kind === "starburst"
                      ? 750 + this.rng() * 550
                      : 650 + this.rng() * 500;
            const size =
                kind === "starburst"
                    ? 10 + this.rng() * 14
                    : kind === "ember"
                      ? 4 + this.rng() * 6
                      : 5 + this.rng() * 8;
            const color = palette[Math.floor(this.rng() * palette.length)] ?? Theme.color.bulbLit;
            const points = kind === "starburst" && this.rng() < 0.35 ? 8 : 4;

            this.particles.push({
                kind,
                u,
                v,
                du,
                dv,
                ageMs: 0,
                lifeMs,
                size,
                color,
                rotation: this.rng() * Math.PI,
                spin: (this.rng() * 2 - 1) * 1.4,
                points,
            });
        }
    }
}

function easeOutCubic(t: number): number {
    const inv = 1 - Math.max(0, Math.min(1, t));
    return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
    const clamped = Math.max(0, Math.min(1, t));
    return clamped * clamped * clamped;
}
