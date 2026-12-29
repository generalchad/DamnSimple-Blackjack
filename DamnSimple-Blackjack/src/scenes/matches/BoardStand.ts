import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { ScreenCover } from "../../ui/MatchView";
import { EYE_HEIGHT } from "../components/FeltFraming";
import { createFeltCamera, screenAspect } from "../components/FeltView";
import { createTableLights } from "../components/TableLights";
import type { CameraSight } from "../cues/CueCamera";
import { FloorKit, toScene } from "../floor/FloorKit";
import { createStationLight } from "../floor/StationLight";
import { BoardBounds, frameBoard } from "./BoardFraming";

/** The lights over a board that lies on a table, and the eyes of the player who looks straight down at it. */
export class BoardStand {
    /** The middle of the playing surface. Whatever moves on it hangs from here. */
    public readonly surface: TransformNode;
    public readonly camera: UniversalCamera;
    private readonly light: DirectionalLight;
    private readonly straight: number;

    /** @param height How high the playing surface is above the floor, in metres. */
    constructor(
        private readonly kit: FloorKit,
        name: string,
        height: number,
    ) {
        this.light = createStationLight(kit, `${name}Light`);
        this.surface = kit.hang(new TransformNode(`${name}Surface`, kit.scene));
        this.surface.position.y = toScene(height);
        const { ambient, lamp } = createTableLights(this.surface);
        kit.own(ambient);
        kit.own(lamp);
        this.camera = createFeltCamera(kit, `${name}Camera`, this.surface);
        this.straight = this.camera.rotation.y;
    }

    /** Lights the furniture. Whatever hangs from the surface has lights of its own. */
    public lightUp(meshes: readonly Mesh[]): void {
        this.light.includedOnlyMeshes = [...meshes];
    }

    /** @param isAcross Whether the player sits on the far side, and so sees the board the other way round. */
    public frame(bounds: BoardBounds, cover: ScreenCover, isAcross = false): void {
        const { fieldOfView, x, z, heading } = this.lookDown(bounds, cover, isAcross);
        this.camera.fov = fieldOfView;
        this.camera.position.x = x;
        this.camera.position.z = z;
        this.camera.rotation.y = heading;
    }

    /** What a camera shows that looks straight down and has the whole board on the screen. */
    public lookDown(bounds: BoardBounds, cover: ScreenCover, isAcross = false): CameraSight {
        const { fieldOfView, x, z, isTurned } = frameBoard(bounds, screenAspect(this.kit), cover);
        const side = isAcross ? -1 : 1;
        return {
            fieldOfView,
            x: x * side,
            y: EYE_HEIGHT,
            z: z * side,
            heading: this.straight - (isTurned ? Math.PI / 2 : 0) + (isAcross ? Math.PI : 0),
            pitch: Math.PI / 2,
        };
    }
}
