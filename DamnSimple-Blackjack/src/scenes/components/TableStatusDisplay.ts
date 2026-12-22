import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Observer } from "@babylonjs/core/Misc/observable";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";
import {
    Constants,
    DEFAULT_QUALITY_LEVEL,
    QualityLevel,
    QualitySettings,
    TableStatusParticleMode,
} from "../../Constants";
import { paintStarburst } from "../../ui/Motifs";
import { Theme } from "../../ui/Theme";
import { prefersReducedMotion } from "../../utils/ReducedMotion";
import { SURFACE_DRAW_ORDER } from "./CardDrawOrder";
import {
    TABLE_STATUS_CANVAS_HEIGHT,
    TABLE_STATUS_CANVAS_WIDTH,
    TABLE_STATUS_TEXT_V,
    arcUvToWorld,
    buildStatusArcGeometry,
} from "./TableStatusArc";
import {
    PopOutBurstKind,
    TABLE_STATUS_TONES,
    TableStatusFadeController,
    TableStatusPresentation,
    TableStatusSurfaceEffects,
    TableStatusTypography,
    computeTableStatusTypography,
} from "./TableStatusModel";

export interface TableStatusMetadata {
    text: string;
    tone: string;
    visible: boolean;
}

const MAX_FRAME_DELTA_MS = 100;
const STARBURST_TEXTURE_SIZE = 128;
const MOTE_TEXTURE_SIZE = 64;
const POP_OUT_START_Y = 0.06;

/**
 * Curved, table-integrated status display nested in the open felt band between the payout legend
 * and the insurance arc. Renders luminous lettering, tone-driven color shifts, 2D felt-surface
 * ("table-as-screen") Googie particles, and 3D pop-out bursts that rise above cards on wins.
 */
export class TableStatusDisplay {
    private readonly scene: Scene;
    private readonly mesh: Mesh;
    private readonly material: StandardMaterial;
    private readonly texture: DynamicTexture;
    private readonly ctx: CanvasRenderingContext2D;
    private readonly fade = new TableStatusFadeController();
    private readonly surfaceEffects = new TableStatusSurfaceEffects();
    private readonly starburstPop: ParticleSystem;
    private readonly motePop: ParticleSystem;
    private readonly starburstTexture: DynamicTexture;
    private readonly moteTexture: DynamicTexture;
    private readonly frameObserver: Nullable<Observer<Scene>>;

    private particleMode: TableStatusParticleMode;
    private readonly reducedMotion: boolean;
    private elapsedSec = 0;
    private dirty = true;
    private activeBurstKind: PopOutBurstKind = "none";
    private activeTypography: TableStatusTypography = computeTableStatusTypography("", TABLE_STATUS_CANVAS_WIDTH);
    private disposed = false;

    constructor(root: TransformNode, qualityLevel: QualityLevel = DEFAULT_QUALITY_LEVEL) {
        const scene = root.getScene();
        this.scene = scene;
        this.particleMode = QualitySettings[qualityLevel].tableStatusParticles;
        this.reducedMotion = prefersReducedMotion();
        this.surfaceEffects.setConfig(this.particleMode, this.reducedMotion);

        this.texture = new DynamicTexture(
            "tableStatusTexture",
            { width: TABLE_STATUS_CANVAS_WIDTH, height: TABLE_STATUS_CANVAS_HEIGHT },
            scene,
            true,
        );
        this.texture.hasAlpha = true;
        this.texture.getAlphaFromRGB = false;
        this.texture.wrapU = Texture.CLAMP_ADDRESSMODE;
        this.texture.wrapV = Texture.CLAMP_ADDRESSMODE;
        // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
        this.ctx = this.texture.getContext() as unknown as CanvasRenderingContext2D;

        this.material = new StandardMaterial("tableStatusMaterial", scene);
        this.material.disableLighting = true;
        this.material.emissiveTexture = this.texture;
        this.material.emissiveColor = Color3.White();
        this.material.diffuseTexture = this.texture;
        this.material.useAlphaFromDiffuseTexture = true;
        this.material.transparencyMode = Material.MATERIAL_ALPHABLEND;
        this.material.disableDepthWrite = true;
        this.material.backFaceCulling = true;

        this.mesh = this.buildRibbonMesh();
        this.mesh.parent = root;
        this.mesh.material = this.material;
        this.mesh.isPickable = false;
        this.mesh.renderingGroupId = 0;
        this.mesh.alphaIndex = SURFACE_DRAW_ORDER;
        this.mesh.metadata = { text: "", tone: "neutral", visible: false } satisfies TableStatusMetadata;

        this.starburstTexture = createStarburstParticleTexture(scene, "tableStatusStarburstTex");
        this.moteTexture = createMoteParticleTexture(scene, "tableStatusMoteTex");
        this.starburstPop = this.createPopOutSystem("tableStatusStarburstPop", this.starburstTexture, 120);
        this.motePop = this.createPopOutSystem("tableStatusMotePop", this.moteTexture, 180);

        this.paintSurface();
        this.frameObserver = scene.onBeforeRenderObservable.add(() => this.onFrame());
    }

    public setStatus(status: TableStatusPresentation): void {
        if (this.disposed) {
            return;
        }
        const prev = this.fade.getActive();
        this.fade.setTarget(status);
        this.mesh.metadata = {
            text: status.text,
            tone: status.tone,
            visible: status.text !== "",
        } satisfies TableStatusMetadata;
        if (prev.text !== status.text || prev.tone !== status.tone || prev.transitionKey !== status.transitionKey) {
            this.dirty = true;
        }
    }

    public setQualityLevel(level: QualityLevel): void {
        if (this.disposed) {
            return;
        }
        this.particleMode = QualitySettings[level].tableStatusParticles;
        this.surfaceEffects.setConfig(this.particleMode, this.reducedMotion);
        if (this.surfaceEffects.isDisabled()) {
            this.stopPopOutParticles();
        }
        this.dirty = true;
    }

    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        if (this.frameObserver !== null) {
            this.scene.onBeforeRenderObservable.remove(this.frameObserver);
        }
        this.starburstPop.dispose();
        this.motePop.dispose();
        this.starburstTexture.dispose();
        this.moteTexture.dispose();
        this.mesh.dispose();
        this.material.dispose();
        this.texture.dispose();
    }

    private buildRibbonMesh(): Mesh {
        const geometry = buildStatusArcGeometry();
        const normals: number[] = [];
        VertexData.ComputeNormals(geometry.positions, geometry.indices, normals);
        const vertexData = new VertexData();
        vertexData.positions = geometry.positions;
        vertexData.normals = normals;
        vertexData.uvs = geometry.uvs;
        vertexData.indices = geometry.indices;
        const mesh = new Mesh("tableStatusDisplay", this.scene);
        vertexData.applyToMesh(mesh);
        return mesh;
    }

    private createPopOutSystem(name: string, texture: DynamicTexture, capacity: number): ParticleSystem {
        const system = new ParticleSystem(name, capacity, this.scene);
        system.particleTexture = texture;
        system.emitter = this.mesh;
        system.blendMode = ParticleSystem.BLENDMODE_ADD;
        // Render above all card groups so 3D particles clearly pop off the table toward the camera.
        system.renderingGroupId = Constants.MAX_SPLIT_HANDS;
        system.emitRate = 0;
        system.gravity = new Vector3(0, -3.4, 0);
        system.minAngularSpeed = -2.2;
        system.maxAngularSpeed = 2.2;
        system.minInitialRotation = 0;
        system.maxInitialRotation = Math.PI * 2;
        system.colorDead = new Color4(1, 0.9, 0.5, 0);

        system.startPositionFunction = (worldMatrix, positionToUpdate) => {
            const span = Math.max(0.08, this.activeTypography.uMax - this.activeTypography.uMin);
            const u = this.activeTypography.uMin + Math.random() * span;
            const v = Math.max(0.18, Math.min(0.82, TABLE_STATUS_TEXT_V + (Math.random() * 2 - 1) * 0.22));
            const point = arcUvToWorld(u, v, POP_OUT_START_Y);
            Vector3.TransformCoordinatesFromFloatsToRef(point.x, point.y, point.z, worldMatrix, positionToUpdate);
        };

        system.startDirectionFunction = (worldMatrix, directionToUpdate) => {
            const isBlackjack = this.activeBurstKind === "blackjack";
            const spread = isBlackjack ? 2.4 : 1.5;
            const minUp = isBlackjack ? 3.2 : 2.0;
            const maxUp = isBlackjack ? 6.5 : 4.0;
            Vector3.TransformNormalFromFloatsToRef(
                (Math.random() * 2 - 1) * spread,
                minUp + Math.random() * (maxUp - minUp),
                (Math.random() * 2 - 1) * spread * 0.8,
                worldMatrix,
                directionToUpdate,
            );
        };

        system.start();
        return system;
    }

    private triggerPopOutBurst(kind: PopOutBurstKind): void {
        if (kind === "none" || this.reducedMotion || this.particleMode === "off") {
            return;
        }
        this.activeBurstKind = kind;
        const density = this.particleMode === "full" ? 1.0 : 0.55;

        if (kind === "win") {
            this.starburstPop.color1 = Color4.FromHexString("#FFF6D2FF");
            this.starburstPop.color2 = Color4.FromHexString("#E9B43CFF");
            this.starburstPop.minSize = 0.14;
            this.starburstPop.maxSize = 0.28;
            this.starburstPop.minLifeTime = 0.7;
            this.starburstPop.maxLifeTime = 1.25;
            this.starburstPop.manualEmitCount = Math.round(14 * density);

            this.motePop.color1 = Color4.FromHexString("#FFF6D2FF");
            this.motePop.color2 = Color4.FromHexString("#D6AA5CFF");
            this.motePop.minSize = 0.08;
            this.motePop.maxSize = 0.18;
            this.motePop.minLifeTime = 0.65;
            this.motePop.maxLifeTime = 1.15;
            this.motePop.manualEmitCount = Math.round(20 * density);
            return;
        }

        // Blackjack: dramatic gold starbursts plus Googie neon-pink and turquoise motes.
        this.starburstPop.color1 = Color4.FromHexString("#FFF6D2FF");
        this.starburstPop.color2 = Color4.FromHexString("#FF5FA2FF");
        this.starburstPop.minSize = 0.18;
        this.starburstPop.maxSize = 0.36;
        this.starburstPop.minLifeTime = 0.85;
        this.starburstPop.maxLifeTime = 1.55;
        this.starburstPop.manualEmitCount = Math.round(30 * density);

        this.motePop.color1 = Color4.FromHexString("#3FE0D0FF");
        this.motePop.color2 = Color4.FromHexString("#FF5FA2FF");
        this.motePop.minSize = 0.1;
        this.motePop.maxSize = 0.22;
        this.motePop.minLifeTime = 0.8;
        this.motePop.maxLifeTime = 1.45;
        this.motePop.manualEmitCount = Math.round(46 * density);
    }

    private stopPopOutParticles(): void {
        this.starburstPop.reset();
        this.motePop.reset();
    }

    private onFrame(): void {
        if (this.disposed) {
            return;
        }
        const rawDelta = this.scene.getEngine().getDeltaTime();
        const deltaMs = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, Number.isFinite(rawDelta) ? rawDelta : 0));
        this.elapsedSec += deltaMs / 1000;

        const fadeResult = this.fade.step(deltaMs, this.reducedMotion);
        if (fadeResult.enteredStatus !== null) {
            const entered = fadeResult.enteredStatus;
            const typography = computeTableStatusTypography(entered.text, TABLE_STATUS_CANVAS_WIDTH);
            this.activeTypography = typography;
            const toneStyle = TABLE_STATUS_TONES[entered.tone];
            this.surfaceEffects.triggerForTone(entered.tone, typography.uMin, typography.uMax);
            this.triggerPopOutBurst(toneStyle.popOutBurst);
            this.dirty = true;
        }

        const active = this.fade.getActive();
        this.activeTypography = computeTableStatusTypography(active.text, TABLE_STATUS_CANVAS_WIDTH);
        const alpha = this.fade.getDisplayedAlpha();
        const isVisible = alpha > 0.01 && active.text !== "";

        const effectsChanged = this.surfaceEffects.step(
            deltaMs,
            active.tone,
            isVisible,
            this.activeTypography.uMin,
            this.activeTypography.uMax,
        );

        const toneStyle = TABLE_STATUS_TONES[active.tone];
        const pulseActive = isVisible && !this.reducedMotion && toneStyle.pulseHz > 0;

        if (this.dirty || fadeResult.changed || effectsChanged || pulseActive) {
            this.paintSurface();
            this.dirty = false;
        }
    }

    private paintSurface(): void {
        const ctx = this.ctx;
        const w = TABLE_STATUS_CANVAS_WIDTH;
        const h = TABLE_STATUS_CANVAS_HEIGHT;
        ctx.clearRect(0, 0, w, h);

        const active = this.fade.getActive();
        const alpha = this.fade.getDisplayedAlpha();
        const hasEffects = this.surfaceEffects.hasActiveEffects();
        if ((active.text === "" || alpha <= 0.001) && !hasEffects) {
            this.texture.update(false);
            return;
        }

        const style = TABLE_STATUS_TONES[active.tone];
        const typography = this.activeTypography;
        const centerX = w * 0.5;
        const centerY = h * TABLE_STATUS_TEXT_V;
        const pulseWave =
            !this.reducedMotion && style.pulseHz > 0 ? Math.sin(this.elapsedSec * style.pulseHz * Math.PI * 2) : 0;
        const pulseScale = 1 + pulseWave * style.pulseAmplitude;

        // Soft felt-illumination wash fading to transparent well before the ribbon borders.
        if (active.text !== "" && alpha > 0.001) {
            ctx.save();
            const washHalfW = Math.max(w * 0.16, ((typography.uMax - typography.uMin) * w) / 2 + 70);
            const washAlpha = Math.min(1, style.feltWashAlpha * alpha * (0.9 + 0.1 * pulseScale));
            const grad = ctx.createRadialGradient(centerX, centerY, 8, centerX, centerY, washHalfW);
            grad.addColorStop(0, style.feltWash);
            grad.addColorStop(0.55, style.feltWash);
            grad.addColorStop(1, "rgba(0, 0, 0, 0)");
            ctx.globalAlpha = washAlpha;
            ctx.fillStyle = grad;
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.scale(1, (h * 0.44) / washHalfW);
            ctx.beginPath();
            ctx.arc(0, 0, washHalfW, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.restore();
        }

        this.paintSweeps(ctx, w, h);
        this.paintSurfaceParticles(ctx, w, h);

        if (active.text !== "" && alpha > 0.001) {
            const scale = this.fade.getDisplayedScale();
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(centerX, centerY);
            ctx.scale(scale, scale);

            ctx.font = `${typography.fontSize}px ${Theme.displayFontFamily}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const measured = ctx.measureText(active.text).width;
            const starOffsetX = measured / 2 + typography.starburstSize * 0.85;
            const starOuter = typography.starburstSize * 0.5;

            // Flanking 4-point Googie starbursts.
            ctx.save();
            ctx.shadowColor = style.glow;
            ctx.shadowBlur = style.glowBlur * 0.7;
            paintStarburst(ctx, -starOffsetX, 0, starOuter, starOuter * 0.36, 4, style.starburst);
            paintStarburst(ctx, starOffsetX, 0, starOuter, starOuter * 0.36, 4, style.starburst);
            ctx.restore();

            // Subtle dark felt-contact drop shadow for crisp figure-ground contrast on green felt.
            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
            ctx.shadowBlur = 10;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 3;
            ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
            ctx.fillText(active.text, 0, 1);
            ctx.restore();

            // Luminous felt-soaking bloom + crisp core lettering.
            ctx.save();
            ctx.shadowColor = style.glow;
            ctx.shadowBlur = style.glowBlur * pulseScale;
            ctx.fillStyle = style.text;
            ctx.fillText(active.text, 0, 0);
            ctx.shadowBlur = style.glowBlur * 0.35;
            ctx.fillText(active.text, 0, 0);
            ctx.restore();

            ctx.restore();
        }

        this.texture.update(false);
    }

    private paintSweeps(ctx: CanvasRenderingContext2D, w: number, h: number): void {
        const sweeps = this.surfaceEffects.getSweeps();
        if (sweeps.length === 0) {
            return;
        }
        for (const sweep of sweeps) {
            const t = Math.max(0, Math.min(1, sweep.ageMs / sweep.durationMs));
            const fade = Math.sin(t * Math.PI);
            const uCenter = sweep.direction === 1 ? -0.15 + t * 1.3 : 1.15 - t * 1.3;
            const halfW = sweep.widthU * w * 0.5;
            const xCenter = uCenter * w;

            ctx.save();
            ctx.globalAlpha = fade * 0.42;
            const grad = ctx.createLinearGradient(xCenter - halfW, 0, xCenter + halfW, 0);
            grad.addColorStop(0, "rgba(0, 0, 0, 0)");
            grad.addColorStop(0.5, sweep.color);
            grad.addColorStop(1, "rgba(0, 0, 0, 0)");
            ctx.fillStyle = grad;

            // Feathered vertical ellipse keeps the shimmer from ever showing hard ribbon edges.
            ctx.beginPath();
            ctx.ellipse(xCenter, h * TABLE_STATUS_TEXT_V, halfW, h * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    private paintSurfaceParticles(ctx: CanvasRenderingContext2D, w: number, h: number): void {
        const particles = this.surfaceEffects.getParticles();
        if (particles.length === 0) {
            return;
        }
        for (const p of particles) {
            const t = Math.max(0, Math.min(1, p.ageMs / p.lifeMs));
            const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
            const x = p.u * w;
            const y = p.v * h;
            const size = p.kind === "ember" ? p.size * (1 - 0.5 * t) : p.size * (0.65 + 0.55 * Math.sin(t * Math.PI));

            ctx.save();
            ctx.globalAlpha = Math.max(0, alpha * 0.92);
            ctx.translate(x, y);
            ctx.rotate(p.rotation);
            if (p.kind === "starburst") {
                ctx.shadowColor = p.color;
                ctx.shadowBlur = 10;
                paintStarburst(ctx, 0, 0, size, size * 0.36, p.points, p.color);
            } else {
                const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
                grad.addColorStop(0, p.color);
                grad.addColorStop(1, "rgba(0, 0, 0, 0)");
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(0, 0, size, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
}

function createStarburstParticleTexture(scene: Scene, name: string): DynamicTexture {
    const texture = new DynamicTexture(
        name,
        { width: STARBURST_TEXTURE_SIZE, height: STARBURST_TEXTURE_SIZE },
        scene,
        false,
    );
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const center = STARBURST_TEXTURE_SIZE / 2;
    ctx.clearRect(0, 0, STARBURST_TEXTURE_SIZE, STARBURST_TEXTURE_SIZE);

    const glow = ctx.createRadialGradient(center, center, 2, center, center, center * 0.95);
    glow.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    glow.addColorStop(0.35, "rgba(255, 244, 210, 0.45)");
    glow.addColorStop(1, "rgba(255, 244, 210, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center, center, center * 0.95, 0, Math.PI * 2);
    ctx.fill();

    paintStarburst(ctx, center, center, center * 0.86, center * 0.24, 8, "#FFFFFF");
    texture.hasAlpha = true;
    texture.getAlphaFromRGB = false;
    texture.update(false);
    return texture;
}

function createMoteParticleTexture(scene: Scene, name: string): DynamicTexture {
    const texture = new DynamicTexture(name, { width: MOTE_TEXTURE_SIZE, height: MOTE_TEXTURE_SIZE }, scene, false);
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const center = MOTE_TEXTURE_SIZE / 2;
    ctx.clearRect(0, 0, MOTE_TEXTURE_SIZE, MOTE_TEXTURE_SIZE);

    const grad = ctx.createRadialGradient(center, center, 1, center, center, center);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.45, "rgba(255, 255, 255, 0.6)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(center, center, center, 0, Math.PI * 2);
    ctx.fill();

    texture.hasAlpha = true;
    texture.getAlphaFromRGB = false;
    texture.update(false);
    return texture;
}
