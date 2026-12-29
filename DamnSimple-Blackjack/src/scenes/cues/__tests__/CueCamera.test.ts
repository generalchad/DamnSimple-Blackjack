import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { CameraSight, CueCamera } from "../CueCamera";

const FRAME = 1 / 60;
const STANDING: CameraSight = { x: 0, y: 4, z: 8, heading: Math.PI, pitch: 0.4, fieldOfView: 1 };

/** Stands in for a vector, which Jest cannot load. */
class Spot {
    public x = 0;
    public y = 0;
    public z = 0;

    public set(x: number, y: number, z: number): void {
        Object.assign(this, { x, y, z });
    }
}

function open(isInstant = false) {
    const camera = { position: new Spot(), rotation: new Spot(), fov: 0 };
    return { camera, eyes: new CueCamera(camera as unknown as UniversalCamera, () => isInstant) };
}

it("starts where it is told to look from", () => {
    const { camera, eyes } = open();
    eyes.follow(FRAME, STANDING, "standing");
    expect(camera.position).toMatchObject({ x: 0, y: 4, z: 8 });
    expect(camera.fov).toBe(1);
});

it("follows a player who walks without falling behind", () => {
    const { camera, eyes } = open();
    for (let step = 0; step <= 30; step++) {
        eyes.follow(FRAME, { ...STANDING, x: step * 0.16 }, "standing");
        expect(camera.position.x).toBeCloseTo(step * 0.16, 9);
    }
});

it("moves smoothly to somewhere else to look from, and gets there", () => {
    const { camera, eyes } = open();
    eyes.follow(FRAME, STANDING, "standing");
    const above: CameraSight = { x: 0, y: 11, z: 0, heading: -Math.PI, pitch: Math.PI / 2, fieldOfView: 0.8 };
    let last = { ...camera.position };
    for (let step = 0; step < 90; step++) {
        eyes.follow(FRAME, above, "above");
        const { x, y, z } = camera.position;
        expect(Math.hypot(x - last.x, y - last.y, z - last.z)).toBeLessThan(0.6);
        // It does not spin round for a heading that is the same the other way.
        expect(Math.abs(camera.rotation.y - -Math.PI)).toBeLessThan(0.01);
        last = { ...camera.position };
    }
    expect(eyes.distanceLeft).toBe(0);
    expect(camera.position).toMatchObject({ x: 0, y: 11, z: 0 });
});

it("smooths a sudden jump of the same sight too", () => {
    const { camera, eyes } = open();
    eyes.follow(FRAME, STANDING, "down");
    eyes.follow(FRAME, { ...STANDING, y: 5 }, "down");
    expect(camera.position.y).toBeLessThan(4.2);
});

it("jumps for somebody who asked for less motion", () => {
    const { camera, eyes } = open(true);
    eyes.follow(FRAME, STANDING, "standing");
    eyes.follow(FRAME, { ...STANDING, y: 11 }, "above");
    expect(camera.position.y).toBe(11);
});
