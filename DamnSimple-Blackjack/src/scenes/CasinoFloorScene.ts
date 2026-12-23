import { Camera } from "@babylonjs/core/Cameras/camera";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CASINO_FLOOR } from "../casino/floor/CasinoFloor";
import { FloorLayout, FloorStation } from "../casino/floor/FloorLayout";
import { outlineContains } from "../casino/floor/FloorOutline";
import { mapFloor } from "../casino/floor/FloorRoute";
import { FIELD_OF_VIEW, VIEW_DISTANCE } from "../casino/floor/FloorView";
import { FloorWalker } from "../casino/floor/FloorWalker";
import { stationName } from "../casino/floor/StationNames";
import { placeTable } from "../casino/floor/StationPlacement";
import { findStationInReach } from "../casino/floor/StationTriggers";
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { GameState } from "../game/GameState";
import { GameStorage } from "../game/GameStorage";
import { TableMode } from "../game/TableSession";
import { GAME_LOADERS } from "../games/GameFiles";
import { getMultiplayerServiceUrl } from "../online/ClientConfig";
import { announce } from "../ui/Announcer";
import { FloorUI } from "../ui/FloorUI";
import { HudHost } from "../ui/HudHost";
import { StationOffer } from "../ui/StationOffer";
import { Theme } from "../ui/Theme";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import type { FloorSeat } from "./GameScene";
import { FLOOR_LAYER } from "./SceneLayers";
import { CameraGlide, CameraView, showView, viewThrough } from "./floor/CameraGlide";
import { buildDoorSigns, createChasingBulbs } from "./floor/NeonSigns";
import { FloorKit, toScene } from "./floor/FloorKit";
import { buildRooms } from "./floor/RoomShells";
import { Seat, SeatMemory } from "./floor/SeatMemory";
import { buildStationShells, StandIns } from "./floor/StationShells";
import { WalkControls } from "./floor/WalkControls";
import { WalkMarker } from "./floor/WalkMarker";

const EYE_HEIGHT = 1.6;
/** Nearer than a player can get to a wall, even in the corner of a wide view. */
const NEAREST_VIEW = 0.1;
/** The longest moment to walk in one frame, so that coming back to a hidden tab does not leap ahead. */
const MAX_STEP_MS = 100;
/** A camera any higher is above a table and looking down, with neither its lamp nor its stools in view. */
const LOOKING_DOWN_HEIGHT = 2.05;
/** How long the camera takes to sit down or stand up, in seconds. */
const GLIDE_TIME = 0.9;

/** What the floor needs from the game it is part of. */
export interface FloorHost {
    /** Builds the real table at a place on the floor. Returns what its player looks through, or null if it failed. */
    openTable(mode: TableMode, seat: FloorSeat): Camera | null;
    closeTable(): void;
    openSettings(): void;
}

interface SeatAtTable {
    readonly station: FloorStation;
    /** What the player sees the real table through. */
    readonly camera: Camera;
}

/**
 * The casino floor, seen by someone standing in it. It stays in place round a table that the player sits at, and
 * shares its scene with it, so `dispose` must remove everything it added.
 */
export class CasinoFloorScene {
    public readonly walker: FloorWalker;
    private readonly kit: FloorKit;
    private readonly camera: UniversalCamera;
    private readonly controls: WalkControls;
    private readonly marker: WalkMarker;
    private readonly standIns: StandIns;
    private readonly seatMemory: SeatMemory;
    private panels!: FloorUI;
    private roomName = "";
    /** The station the player could sit down at. */
    private nearby: FloorStation | null = null;
    /** Where the player sits, or is about to. Null while they are on their feet. */
    private seat: SeatAtTable | null = null;
    private glide: CameraGlide | null = null;

    constructor(
        scene: Scene,
        private readonly hud: HudHost,
        private readonly host: FloorHost,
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
        ambient.includeOnlyWithLayerMask = FLOOR_LAYER;

        const frames = buildRooms(this.kit, layout);
        const bulbs = createChasingBulbs(this.kit);
        buildDoorSigns(this.kit, layout, bulbs);
        const { lit, standIns } = buildStationShells(this.kit, layout, bulbs);
        this.standIns = standIns;
        // Slanted, so that upright surfaces catch some of it.
        const light = this.kit.own(new DirectionalLight("stationLight", new Vector3(-0.35, -1, 0.5), scene));
        light.diffuse = Color3.FromHexString(Theme.color.lamp);
        light.specular = light.diffuse.scale(0.3);
        light.intensity = 0.8;
        light.includedOnlyMeshes = [...frames, ...lit];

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
        this.openPanels();

        this.seatMemory = new SeatMemory(
            new KeyValueStorage("dsCasino_", () => window.sessionStorage),
            layout.stations,
        );
        const seat = this.findSeatToResume();
        if (seat === null) {
            this.update(0);
        } else {
            this.sitDown(seat, 0);
        }
    }

    /** A seat the player was in when the page closed, so that a round under way carries on. */
    private findSeatToResume(): Seat | null {
        const seat = this.seatMemory.recall();
        if (seat !== null && (seat.mode === "solo" || getMultiplayerServiceUrl() !== null)) {
            return seat;
        }
        const { gameState } = GameStorage.loadGameState();
        const station = this.layout.stations.find(({ kind }) => kind === "blackjack");
        const hasRound = gameState !== null && gameState !== GameState.Initial;
        return hasRound && station !== undefined ? { station, mode: "solo" } : null;
    }

    private openPanels(): void {
        const panels = new FloorUI(this.hud.root, () => this.host.openSettings());
        this.panels = panels;
        this.hud.attach({
            handleKey: (press) => panels.handleKey(press) || this.controls.handleKey(press),
            getTableMessage: () => null,
            applyUIScale: () => undefined,
        });
    }

    private closePanels(): void {
        this.panels.dispose();
        this.hud.detach();
    }

    private createCamera(scene: Scene): UniversalCamera {
        const camera = this.kit.own(new UniversalCamera("floorCamera", Vector3.Zero(), scene));
        camera.fov = FIELD_OF_VIEW;
        camera.minZ = toScene(NEAREST_VIEW);
        camera.maxZ = toScene(VIEW_DISTANCE);
        camera.layerMask |= FLOOR_LAYER;
        camera.rotationQuaternion = Quaternion.Identity();
        // Looking straight down at a table, only the camera's own turn says which way is up.
        camera.updateUpVectorFromRotation = true;
        scene.activeCamera = camera;
        return camera;
    }

    private update(seconds: number): void {
        if (this.glide !== null) {
            this.glide.step(this.camera, seconds);
            return;
        }
        if (this.seat !== null) {
            return;
        }
        this.controls.step(seconds);
        this.lookFromStanding();
        this.marker.update(this.walker.target, seconds);
        this.noticeSurroundings();
    }

    private lookFromStanding(): CameraView {
        const { position, heading, pitch } = this.walker;
        this.camera.position.set(toScene(position.x), toScene(EYE_HEIGHT), toScene(position.z));
        this.camera.rotationQuaternion = Quaternion.RotationYawPitchRoll(heading, pitch, 0);
        this.camera.unfreezeProjectionMatrix();
        return viewThrough(this.camera);
    }

    /** Says which room the player walks into, and shows the station they stop at. */
    private noticeSurroundings(): void {
        const { position, heading, target } = this.walker;
        const room = this.layout.rooms.find(({ outline }) => outlineContains(outline, position));
        if (room !== undefined && room.name !== this.roomName) {
            this.roomName = room.name;
            announce(room.name);
        }
        // Someone on their way to one table should not be offered every table they pass.
        const nearby = target === null ? findStationInReach(this.layout, position, heading) : null;
        if (nearby !== this.nearby) {
            this.nearby = nearby;
            this.panels.showOffer(nearby === null ? null : this.offerOf(nearby));
        }
    }

    private offerOf(station: FloorStation): StationOffer {
        const name = stationName(station);
        if (!(station.kind in GAME_LOADERS)) {
            return { name };
        }
        return {
            name,
            onSitDown: () => this.sitDown({ station, mode: "solo" }),
            onJoinOnline:
                getMultiplayerServiceUrl() === null ? undefined : () => this.sitDown({ station, mode: "online" }),
        };
    }

    private sitDown(seat: Seat, duration = glideTime()): void {
        this.controls.setEnabled(false);
        this.walker.stop();
        this.marker.update(null, 0);
        this.closePanels();
        this.openTable(seat, this.lookFromStanding(), duration);
    }

    /** Puts the real table in place, and moves the camera from a view to the one its player has. */
    private openTable(seat: Seat, from: CameraView, duration: number): void {
        const { station, mode } = seat;
        const camera = this.host.openTable(mode, {
            placement: placeTable(station),
            onStandUp: () => this.standUp(),
            onPlaySolo: () => this.playSolo(),
        });
        if (camera === null) {
            return;
        }
        this.seat = { station, camera };
        this.seatMemory.remember(seat);
        this.hud.setVisible(false);
        // Until the table can be drawn, its stand-in keeps the place from looking empty.
        this.camera.getScene().executeWhenReady(() => {
            if (this.seat?.camera !== camera) {
                return;
            }
            this.standIns.setShown(station.id, "table", false);
            this.startGlide(
                station,
                from,
                () => viewThrough(camera),
                duration,
                () => {
                    this.camera.getScene().activeCamera = camera;
                },
            );
        });
    }

    /** Takes the real table away, with the camera still where its player was looking from. */
    private closeTable({ station, camera }: SeatAtTable): CameraView {
        const from = viewThrough(camera);
        this.seat = null;
        showView(this.camera, from);
        this.camera.getScene().activeCamera = this.camera;
        this.standIns.setShown(station.id, "table", true);
        this.host.closeTable();
        return from;
    }

    private playSolo(): void {
        if (this.seat !== null) {
            const { station } = this.seat;
            this.openTable({ station, mode: "solo" }, this.closeTable(this.seat), glideTime());
        }
    }

    private standUp(): void {
        if (this.seat === null) {
            return;
        }
        const { station } = this.seat;
        const from = this.closeTable(this.seat);
        this.seatMemory.forget();
        this.walker.standAt(station.approach, station.heading);
        this.openPanels();
        this.nearby = null;
        this.hud.setVisible(false);
        this.startGlide(
            station,
            from,
            () => this.lookFromStanding(),
            glideTime(),
            () => {
                this.controls.setEnabled(true);
            },
        );
    }

    /** Moves the camera with every panel hidden. */
    private startGlide(
        station: FloorStation,
        from: CameraView,
        readEnd: () => CameraView,
        duration: number,
        onArrive: () => void,
    ): void {
        this.glide = new CameraGlide(from, readEnd, duration, (camera, hasArrived) => {
            const isLookingDown = camera.position.y > toScene(LOOKING_DOWN_HEIGHT);
            this.standIns.setShown(station.id, "surroundings", !isLookingDown);
            if (hasArrived) {
                this.glide = null;
                this.hud.setVisible(true);
                onArrive();
            }
        });
    }

    public dispose(): void {
        this.closePanels();
        this.kit.dispose();
    }
}

function glideTime(): number {
    return prefersReducedMotion() ? 0 : GLIDE_TIME;
}
