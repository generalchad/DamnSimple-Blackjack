import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CASINO_FLOOR, FloorLayout } from "../casino/floor/FloorLayout";
import { Theme } from "../ui/Theme";
import { buildDoorSigns, createChasingBulbs } from "./floor/NeonSigns";
import { FloorKit, toScene } from "./floor/FloorKit";
import { buildRooms } from "./floor/RoomShells";
import { buildStationShells } from "./floor/StationShells";

const EYE_HEIGHT = 1.6;
const FIELD_OF_VIEW = 1;
const VIEW_DISTANCE = 45;

/**
 * The casino floor, seen by someone standing in it. It shares its scene with the tables, so `dispose` must
 * remove everything it added.
 */
export class CasinoFloorScene {
    private readonly kit: FloorKit;

    constructor(scene: Scene, layout: FloorLayout = CASINO_FLOOR) {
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
        this.addCamera(scene, layout);
    }

    private addCamera(scene: Scene, { spawn }: FloorLayout): void {
        const eyes = new Vector3(toScene(spawn.position.x), toScene(EYE_HEIGHT), toScene(spawn.position.z));
        const camera = this.kit.own(new UniversalCamera("floorCamera", eyes, scene));
        camera.rotation.y = spawn.heading;
        camera.fov = FIELD_OF_VIEW;
        camera.maxZ = toScene(VIEW_DISTANCE);
        // Babylon's own controls, which fly through walls, until the player can walk.
        camera.attachControl(true);
        scene.activeCamera = camera;
    }

    public dispose(): void {
        this.kit.dispose();
    }
}
