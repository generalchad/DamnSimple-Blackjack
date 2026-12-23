import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { Theme } from "../../ui/Theme";
import { FLOOR_LAYER } from "../SceneLayers";
import { FloorKit, TextureShelf } from "./FloorKit";
import { buildDoorSigns, createChasingBulbs } from "./NeonSigns";
import { buildRooms, RoomShells } from "./RoomShells";
import { StandIns, StationShells } from "./StationShells";

/** Draws and lights everything that stands on the floor. The player and the map editor see the same casino. */
export class FloorModel {
    /** What stays when the map changes. */
    private readonly kit: FloorKit;
    private readonly bulbs: DynamicTexture;
    private readonly stations: StationShells;
    private readonly stationLight: DirectionalLight;
    /** The rooms are built anew each time, but not their textures. */
    private readonly shelf = new TextureShelf();
    private roomKit: FloorKit | null = null;
    private rooms: RoomShells = { frames: [], ceilings: [] };

    constructor(private readonly scene: Scene) {
        this.kit = new FloorKit(scene);
        const ambient = this.kit.own(new HemisphericLight("floorAmbient", Vector3.Up(), scene));
        ambient.intensity = 0.45;
        ambient.diffuse = Color3.FromHexString(Theme.color.text);
        ambient.groundColor = ambient.diffuse.scale(0.5);
        ambient.specular = Color3.Black();
        ambient.includeOnlyWithLayerMask = FLOOR_LAYER;
        // Slanted, so that upright surfaces catch some of it.
        this.stationLight = this.kit.own(new DirectionalLight("stationLight", new Vector3(-0.35, -1, 0.5), scene));
        this.stationLight.diffuse = Color3.FromHexString(Theme.color.lamp);
        this.stationLight.specular = this.stationLight.diffuse.scale(0.3);
        this.stationLight.intensity = 0.8;
        this.bulbs = createChasingBulbs(this.kit);
        this.stations = new StationShells(this.kit, this.bulbs);
    }

    public get standIns(): StandIns {
        return this.stations.standIns;
    }

    public get ceilings(): readonly Mesh[] {
        return this.rooms.ceilings;
    }

    /** Draws a layout in place of the last one. */
    public show(layout: FloorLayout): void {
        this.roomKit?.dispose();
        this.roomKit = new FloorKit(this.scene, this.shelf);
        this.rooms = buildRooms(this.roomKit, layout);
        buildDoorSigns(this.roomKit, layout, this.bulbs);
        this.shelf.clearUnused();
        this.showStations(layout);
    }

    /** Draws a layout with the same rooms and doorways as the last one, which is much quicker. */
    public showStations(layout: FloorLayout): void {
        this.stations.show(layout);
        this.stationLight.includedOnlyMeshes = [...this.rooms.frames, ...this.stations.lit];
    }

    public dispose(): void {
        this.roomKit?.dispose();
        this.shelf.dispose();
        this.kit.dispose();
    }
}
