import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { rectContains } from "../casino/floor/FloorGeometry";
import { CASINO_FLOOR, FloorLayout } from "../casino/floor/FloorLayout";
import { mapFloor } from "../casino/floor/FloorRoute";
import { FloorWalker } from "../casino/floor/FloorWalker";
import { announce } from "../ui/Announcer";
import { HudHost } from "../ui/HudHost";
import { Theme } from "../ui/Theme";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import { buildDoorSigns, createChasingBulbs } from "./floor/NeonSigns";
import { FloorKit, toScene } from "./floor/FloorKit";
import { buildRooms } from "./floor/RoomShells";
import { buildStationShells } from "./floor/StationShells";
import { WalkControls } from "./floor/WalkControls";
import { WalkMarker } from "./floor/WalkMarker";

const EYE_HEIGHT = 1.6;
const FIELD_OF_VIEW = 1;
const VIEW_DISTANCE = 45;
/** Nearer than a player can get to a wall, even in the corner of a wide view. */
const NEAREST_VIEW = 0.1;
/** The longest moment to walk in one frame, so that coming back to a hidden tab does not leap ahead. */
const MAX_STEP_MS = 100;

/**
 * The casino floor, seen by someone standing in it. It shares its scene with the tables, so `dispose` must
 * remove everything it added.
 */
export class CasinoFloorScene {
    public readonly walker: FloorWalker;
    private readonly kit: FloorKit;
    private readonly camera: UniversalCamera;
    private readonly controls: WalkControls;
    private readonly marker: WalkMarker;
    private roomName = "";

    constructor(
        scene: Scene,
        private readonly hud: HudHost,
        private readonly layout: FloorLayout = CASINO_FLOOR,
    ) {
        this.kit = new FloorKit(scene);
        const page = Color3.FromHexString(Theme.color.page);
        scene.clearColor = new Color4(page.r, page.g, page.b, 1);

        const ambient = this.kit.own(new HemisphericLight("floorAmbient", Vector3.Up(), scene));
        ambient.intensity = 0.45;
        ambient.diffuse = Color3.FromHexString(Theme.color.text);
        ambient.groundColor = ambient.diffuse.scale(0.5);
        ambient.specular = Color3.Black();

        const frames = buildRooms(this.kit, layout);
        const bulbs = createChasingBulbs(this.kit);
        buildDoorSigns(this.kit, layout, bulbs);
        const stations = buildStationShells(this.kit, layout, bulbs);
        // Slanted, so that upright surfaces catch some of it.
        const light = this.kit.own(new DirectionalLight("stationLight", new Vector3(-0.35, -1, 0.5), scene));
        light.diffuse = Color3.FromHexString(Theme.color.lamp);
        light.specular = light.diffuse.scale(0.3);
        light.intensity = 0.8;
        light.includedOnlyMeshes = [...frames, ...stations];

        this.walker = new FloorWalker(layout, prefersReducedMotion);
        // Now, while the loading sign is up, rather than on the player's first tap.
        mapFloor(layout);
        this.marker = new WalkMarker(this.kit);
        this.camera = this.createCamera(scene);
        this.controls = this.kit.own(new WalkControls(this.camera, EYE_HEIGHT, layout, this.walker));
        const observer = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime(), MAX_STEP_MS) / 1000);
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(observer) });
        hud.attach({
            handleKey: (press) => this.controls.handleKey(press),
            getTableMessage: () => null,
            applyUIScale: () => undefined,
        });
        this.update(0);
    }

    private createCamera(scene: Scene): UniversalCamera {
        const camera = this.kit.own(new UniversalCamera("floorCamera", Vector3.Zero(), scene));
        camera.fov = FIELD_OF_VIEW;
        camera.minZ = toScene(NEAREST_VIEW);
        camera.maxZ = toScene(VIEW_DISTANCE);
        scene.activeCamera = camera;
        return camera;
    }

    private update(seconds: number): void {
        this.controls.step(seconds);
        const { position, heading, pitch, target } = this.walker;
        this.camera.position.set(toScene(position.x), toScene(EYE_HEIGHT), toScene(position.z));
        this.camera.rotation.set(pitch, heading, 0);
        this.marker.update(target, seconds);

        const room = this.layout.rooms.find((candidate) => rectContains(candidate, position));
        if (room !== undefined && room.name !== this.roomName) {
            this.roomName = room.name;
            announce(room.name);
        }
    }

    public dispose(): void {
        this.hud.detach();
        this.kit.dispose();
    }
}
