import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { FloorPoint } from "../../casino/floor/FloorGeometry";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { sightFrom } from "../../casino/floor/RoomSight";
import { Theme } from "../../ui/Theme";
import { FLOOR_LAYER } from "../SceneLayers";
import { FloorKit, FloorPart, TextureShelf } from "./FloorKit";
import { createChasingBulbs } from "./NeonLights";
import { buildDoorSigns } from "./NeonSigns";
import { buildRooms, RoomShells } from "./RoomShells";
import { createStationLight } from "./StationLight";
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
    private rooms: RoomShells = { frames: [], ceilings: [], parts: [] };
    private signs: readonly FloorPart[] = [];
    private layout: FloorLayout | null = null;

    constructor(private readonly scene: Scene) {
        this.kit = new FloorKit(scene);
        const ambient = this.kit.own(new HemisphericLight("floorAmbient", Vector3.Up(), scene));
        ambient.intensity = 0.45;
        ambient.diffuse = Color3.FromHexString(Theme.color.text);
        ambient.groundColor = ambient.diffuse.scale(0.5);
        ambient.specular = Color3.Black();
        ambient.includeOnlyWithLayerMask = FLOOR_LAYER;
        this.stationLight = createStationLight(this.kit, "stationLight");
        this.bulbs = createChasingBulbs(this.kit);
        this.stations = new StationShells(this.kit, this.bulbs);
    }

    public get standIns(): StandIns {
        return this.stations.standIns;
    }

    public get ceilings(): RoomShells["ceilings"] {
        return this.rooms.ceilings;
    }

    /**
     * Draws a layout in place of the last one.
     * @param hasDial Whether the elevator draws a dial of its own over its doors.
     */
    public show(layout: FloorLayout, hasDial = false): void {
        this.roomKit?.dispose();
        this.roomKit = new FloorKit(this.scene, this.shelf);
        this.rooms = buildRooms(this.roomKit, layout);
        this.signs = buildDoorSigns(this.roomKit, layout, this.bulbs, hasDial);
        this.shelf.clearUnused();
        this.showStations(layout);
    }

    /** Draws a layout with the same rooms and doorways as the last one, which is much quicker. */
    public showStations(layout: FloorLayout): void {
        this.stations.show(layout);
        this.layout = layout;
        this.stationLight.includedOnlyMeshes = [...this.rooms.frames, ...this.stations.lit];
    }

    /**
     * Leaves out the rooms, tables and signs that cannot be seen from a place on the floor, until something is drawn anew.
     * Whatever is drawn once for the whole floor stays, such as stools and door frames.
     */
    public drawFor(eye: FloorPoint): void {
        if (this.layout === null) {
            return;
        }
        const sight = sightFrom(this.layout, eye);
        for (const { mesh, places } of [...this.rooms.parts, ...this.signs, ...this.stations.parts]) {
            const isSeen = places.some((place) => sight.sees(place));
            // Babylon goes through everything that hangs from a mesh each time, even if nothing changes.
            if (mesh.isEnabled(false) !== isSeen) {
                mesh.setEnabled(isSeen);
            }
        }
    }

    public dispose(): void {
        this.roomKit?.dispose();
        this.shelf.dispose();
        this.kit.dispose();
    }
}
