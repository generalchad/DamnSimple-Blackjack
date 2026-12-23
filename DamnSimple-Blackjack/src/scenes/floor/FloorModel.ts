import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { FloorLayout } from "../../casino/floor/FloorLayout";
import { Theme } from "../../ui/Theme";
import { FLOOR_LAYER } from "../SceneLayers";
import { FloorKit } from "./FloorKit";
import { buildDoorSigns, createChasingBulbs } from "./NeonSigns";
import { buildRooms } from "./RoomShells";
import { buildStationShells, StandIns } from "./StationShells";

export interface FloorModel {
    readonly standIns: StandIns;
    readonly ceilings: readonly Mesh[];
}

/** Draws and lights everything that stands on the floor. The player and the map editor see the same casino. */
export function buildFloorModel(kit: FloorKit, layout: FloorLayout): FloorModel {
    const ambient = kit.own(new HemisphericLight("floorAmbient", Vector3.Up(), kit.scene));
    ambient.intensity = 0.45;
    ambient.diffuse = Color3.FromHexString(Theme.color.text);
    ambient.groundColor = ambient.diffuse.scale(0.5);
    ambient.specular = Color3.Black();
    ambient.includeOnlyWithLayerMask = FLOOR_LAYER;

    const { frames, ceilings } = buildRooms(kit, layout);
    const bulbs = createChasingBulbs(kit);
    buildDoorSigns(kit, layout, bulbs);
    const { lit, standIns } = buildStationShells(kit, layout, bulbs);
    // Slanted, so that upright surfaces catch some of it.
    const light = kit.own(new DirectionalLight("stationLight", new Vector3(-0.35, -1, 0.5), kit.scene));
    light.diffuse = Color3.FromHexString(Theme.color.lamp);
    light.specular = light.diffuse.scale(0.3);
    light.intensity = 0.8;
    light.includedOnlyMeshes = [...frames, ...lit];
    return { standIns, ceilings };
}
