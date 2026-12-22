import { Animation } from "@babylonjs/core/Animations/animation";
import { EasingFunction, QuadraticEase } from "@babylonjs/core/Animations/easing";
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { Constants } from "../../Constants";
import { sampleDealMotion } from "./DealMotion";
import { FACE_UP_FLAT_QUAT, QUATERNION_EPSILON } from "./CardLayout";

export interface DealAnimationParams {
    mesh: Mesh;
    targetPos: Vector3;
    targetQuat: Quaternion;
    targetScaling: Vector3;
    turnsFaceUp: boolean;
    concurrent: Promise<void>;
    onComplete: () => void;
}

/** Runs card deal, flip, and rearrange animations and tracks their pending promises. */
export class CardAnimator {
    /** Enough samples of the deal curve that the straight runs between keyframes do not show. */
    private static readonly DEAL_KEYFRAMES = 24;

    private scene: Scene;
    private readonly activeAnimations: Set<Promise<void>> = new Set();

    constructor(scene: Scene) {
        this.scene = scene;
    }

    private trackAnimation(promise: Promise<void>): Promise<void> {
        const tracked = promise.finally(() => {
            this.activeAnimations.delete(tracked);
        });
        this.activeAnimations.add(tracked);
        return tracked;
    }

    /** Plays the deal arc from the mesh's current pose to its target, alongside any other pending work. */
    public animateDeal(params: DealAnimationParams): Promise<void> {
        const { mesh, targetPos, targetQuat, targetScaling, turnsFaceUp, concurrent, onComplete } = params;
        const totalFrames = (Constants.DEAL_DURATION_MS / 1000) * Constants.FPS;
        const startPos = mesh.position.clone();
        const startScaling = mesh.scaling.clone();

        // The easing lives in sampleDealMotion, so the keys are joined by straight runs and need none.
        const positionKeys: { frame: number; value: Vector3 }[] = [];
        const rotationKeys: { frame: number; value: Quaternion }[] = [];
        const scalingKeys: { frame: number; value: Vector3 }[] = [];
        for (let key = 0; key <= CardAnimator.DEAL_KEYFRAMES; key++) {
            const time = key / CardAnimator.DEAL_KEYFRAMES;
            const motion = sampleDealMotion(time);
            const frame = time * totalFrames;

            const position = Vector3.Lerp(startPos, targetPos, motion.travel);
            position.y += motion.lift;
            positionKeys.push({ frame, value: position });

            // Flat and face down is a quarter turn back about the card's width; face up is a quarter
            // turn forward. Turning between them stands the card on end, which is why it must be in the air.
            const tilt = -Math.PI / 2 + (turnsFaceUp ? Math.PI * motion.flip : 0);
            const swing = Quaternion.RotationAxis(Vector3.UpReadOnly, motion.yaw);
            rotationKeys.push({ frame, value: swing.multiply(Quaternion.RotationAxis(Vector3.RightReadOnly, tilt)) });

            scalingKeys.push({ frame, value: Vector3.Lerp(startScaling, targetScaling, motion.travel) });
        }

        const posAnim = new Animation(
            "dealPosAnim",
            "position",
            Constants.FPS,
            Animation.ANIMATIONTYPE_VECTOR3,
            Animation.ANIMATIONLOOPMODE_CONSTANT,
        );
        posAnim.setKeys(positionKeys);

        const rotQuatAnim = new Animation(
            "dealRotQuatAnim",
            "rotationQuaternion",
            Constants.FPS,
            Animation.ANIMATIONTYPE_QUATERNION,
            Animation.ANIMATIONLOOPMODE_CONSTANT,
        );
        rotQuatAnim.setKeys(rotationKeys);

        const scaleAnim = new Animation(
            "dealScaleAnim",
            "scaling",
            Constants.FPS,
            Animation.ANIMATIONTYPE_VECTOR3,
            Animation.ANIMATIONLOOPMODE_CONSTANT,
        );
        scaleAnim.setKeys(scalingKeys);

        const dealPromise = new Promise<void>((resolve) => {
            this.scene.beginDirectAnimation(mesh, [posAnim, rotQuatAnim, scaleAnim], 0, totalFrames, false, 1, () => {
                mesh.position = targetPos;
                mesh.rotationQuaternion = targetQuat.clone();
                mesh.scaling = targetScaling.clone();

                onComplete();
                resolve();
            });
        });

        return this.trackAnimation(Promise.all([concurrent, dealPromise]).then(() => {}));
    }

    public animateFlip(mesh: Mesh, targetQuat: Quaternion): Promise<void> {
        const durationFrames = (Constants.FLIP_DURATION_MS / 1000) * Constants.FPS;
        const easing = new QuadraticEase();
        easing.setEasingMode(EasingFunction.EASINGMODE_EASEINOUT);

        const startQuat = mesh.rotationQuaternion ? mesh.rotationQuaternion.clone() : FACE_UP_FLAT_QUAT.clone();
        if (!mesh.rotationQuaternion) mesh.rotationQuaternion = startQuat.clone();

        const rotQuatAnim = new Animation(
            "flipRotQuatAnim",
            "rotationQuaternion",
            Constants.FPS,
            Animation.ANIMATIONTYPE_QUATERNION,
            Animation.ANIMATIONLOOPMODE_CONSTANT,
        );
        rotQuatAnim.setKeys([
            { frame: 0, value: startQuat },
            { frame: durationFrames, value: targetQuat.clone() },
        ]);
        rotQuatAnim.setEasingFunction(easing);

        const promise = new Promise<void>((resolve) => {
            this.scene.beginDirectAnimation(mesh, [rotQuatAnim], 0, durationFrames, false, 1, () => {
                mesh.rotationQuaternion = targetQuat.clone();

                resolve();
            });
        });
        return this.trackAnimation(promise);
    }

    public animateMeshToTransform(
        mesh: Mesh,
        targetPos: Vector3,
        targetQuat: Quaternion,
        targetScaling: Vector3,
        durationMs: number,
        _isPrimaryAnimation: boolean = false,
    ): Promise<void> {
        const anims: Animation[] = [];
        const frameRate = Constants.FPS;
        const totalFrames = (durationMs / 1000) * frameRate;
        const ease = new QuadraticEase();
        ease.setEasingMode(EasingFunction.EASINGMODE_EASEINOUT);

        if (!mesh.position.equalsWithEpsilon(targetPos)) {
            const posAnim = new Animation(
                `${mesh.id}_pos_trans`,
                "position",
                frameRate,
                Animation.ANIMATIONTYPE_VECTOR3,
                Animation.ANIMATIONLOOPMODE_CONSTANT,
            );
            posAnim.setKeys([
                { frame: 0, value: mesh.position.clone() },
                { frame: totalFrames, value: targetPos },
            ]);
            posAnim.setEasingFunction(ease);
            anims.push(posAnim);
        }

        const currentQuat = mesh.rotationQuaternion || Quaternion.Identity();
        if (!currentQuat.equalsWithEpsilon(targetQuat, QUATERNION_EPSILON)) {
            const rotAnim = new Animation(
                `${mesh.id}_rot_trans`,
                "rotationQuaternion",
                frameRate,
                Animation.ANIMATIONTYPE_QUATERNION,
                Animation.ANIMATIONLOOPMODE_CONSTANT,
            );
            rotAnim.setKeys([
                { frame: 0, value: currentQuat.clone() },
                { frame: totalFrames, value: targetQuat.clone() },
            ]);
            rotAnim.setEasingFunction(ease);
            anims.push(rotAnim);
        }

        if (!mesh.scaling.equalsWithEpsilon(targetScaling)) {
            const scaleAnim = new Animation(
                `${mesh.id}_scale_trans`,
                "scaling",
                frameRate,
                Animation.ANIMATIONTYPE_VECTOR3,
                Animation.ANIMATIONLOOPMODE_CONSTANT,
            );
            scaleAnim.setKeys([
                { frame: 0, value: mesh.scaling.clone() },
                { frame: totalFrames, value: targetScaling },
            ]);
            scaleAnim.setEasingFunction(ease);
            anims.push(scaleAnim);
        }

        if (anims.length === 0) {
            return Promise.resolve();
        }

        const promise = new Promise<void>((resolve) => {
            this.scene.beginDirectAnimation(mesh, anims, 0, totalFrames, false, 1.0, () => {
                mesh.position.copyFrom(targetPos);
                if (mesh.rotationQuaternion) mesh.rotationQuaternion.copyFrom(targetQuat);
                else mesh.rotationQuaternion = targetQuat.clone();
                mesh.scaling.copyFrom(targetScaling);

                resolve();
            });
        });
        return this.trackAnimation(promise);
    }

    /** Drops pending animation promises, as when the table is cleared. */
    public clear(): void {
        this.activeAnimations.clear();
    }

    /** True while a tracked promise or any mesh animation is still active. */
    public isAnimationInProgress(cardMeshes: Iterable<Mesh>): boolean {
        if (this.activeAnimations.size > 0) return true;

        for (const mesh of cardMeshes) {
            if (this.scene.getAllAnimatablesByTarget(mesh).length > 0) {
                return true;
            }
        }
        return false;
    }
}
