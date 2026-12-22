import { Camera } from "@babylonjs/core/Cameras/camera";
import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Everything that decides what a camera shows. */
export interface CameraView {
    readonly position: Vector3;
    readonly rotation: Quaternion;
    readonly projection: Matrix;
}

/** What a camera shows now, wherever it hangs. */
export function viewThrough(camera: Camera): CameraView {
    const world = Matrix.Invert(camera.getViewMatrix(true));
    return {
        position: world.getTranslation(),
        rotation: Quaternion.FromRotationMatrix(world),
        projection: camera.getProjectionMatrix(true).clone(),
    };
}

/** Makes a camera show a view. Its own field of view waits until `unfreezeProjectionMatrix`. */
export function showView(camera: TargetCamera, { position, rotation, projection }: CameraView): void {
    camera.position.copyFrom(position);
    camera.rotationQuaternion = rotation;
    camera.freezeProjectionMatrix(projection);
}

function easeInOutCubic(progress: number): number {
    return progress < 0.5 ? 4 * progress ** 3 : 1 - (2 - 2 * progress) ** 3 / 2;
}

/** A move from one view to another. The end is read each time, because resizing the window changes it. */
export class CameraGlide {
    private elapsed = 0;

    /**
     * @param duration In seconds. Zero arrives on the first step.
     * @param onStep Called after each move, and told when it was the last.
     */
    constructor(
        private readonly from: CameraView,
        private readonly readEnd: () => CameraView,
        private readonly duration: number,
        private readonly onStep: (camera: TargetCamera, hasArrived: boolean) => void,
    ) {}

    public step(camera: TargetCamera, seconds: number): void {
        this.elapsed += seconds;
        const hasArrived = this.elapsed >= this.duration;
        const share = hasArrived ? 1 : easeInOutCubic(this.elapsed / this.duration);
        const { from } = this;
        const end = this.readEnd();
        showView(camera, {
            position: Vector3.Lerp(from.position, end.position, share),
            rotation: Quaternion.Slerp(from.rotation, end.rotation, share),
            projection: Matrix.Lerp(from.projection, end.projection, share),
        });
        this.onStep(camera, hasArrived);
    }
}
