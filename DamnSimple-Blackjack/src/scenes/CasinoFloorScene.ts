import { Camera } from "@babylonjs/core/Cameras/camera";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CASINO_LEVELS, casinoBuilding, CasinoLevel } from "../casino/floor/CasinoBuilding";
import { DirectoryRoom, findGame } from "../casino/floor/FloorDirectory";
import { FloorLayout, FloorStation } from "../casino/floor/FloorLayout";
import { outlineContains } from "../casino/floor/FloorOutline";
import { BEHIND_HEIGHT } from "../casino/floor/BehindView";
import { FloorPoint, turnBetween } from "../casino/floor/FloorGeometry";
import { FIELD_OF_VIEW, VIEW_DISTANCE } from "../casino/floor/FloorView";
import { FloorWalker } from "../casino/floor/FloorWalker";
import { hasOnlineTables, STATION_KINDS } from "../casino/floor/StationKinds";
import { stationName } from "../casino/floor/StationNames";
import { placeTable } from "../casino/floor/StationPlacement";
import { placeToSee, sameSpotInCar, touchOfPanel } from "../casino/floor/CarPanel";
import type { Eyes } from "../casino/floor/FloorTap";
import { findStationInReach } from "../casino/floor/StationTriggers";
import { PLAY_MONEY_NOTICE } from "../Constants";
import { CasinoWalletStorage } from "../core/storage/CasinoWalletStorage";
import { KeyValueStorage } from "../core/storage/KeyValueStorage";
import { GameState, isHandUnderWay } from "../game/GameState";
import { GameStorage } from "../game/GameStorage";
import { TableMode } from "../game/TableSession";
import { hasGames, isPlayable, PlayableGame } from "../games/GameFiles";
import { getMultiplayerServiceUrl } from "../online/ClientConfig";
import type { SeatRefusal, SharedFloor } from "../online/FloorConnection";
import { announce } from "../ui/Announcer";
import { openCashier } from "../ui/Cashier";
import { openElevatorPanel } from "../ui/ElevatorPanel";
import { FloorMapMenu } from "../ui/FloorMapMenu";
import { ConfirmDialog } from "../ui/factories/DialogFactory";
import { FloorUI } from "../ui/FloorUI";
import { gameRules } from "../ui/GameRules";
import { openGameRules } from "../ui/GameRulesDialog";
import { HudHost } from "../ui/HudHost";
import { COMING_SOON, describeOffer, StationOffer } from "../ui/StationOffer";
import { Theme } from "../ui/Theme";
import { Logger } from "../utils/Logger";
import { prefersReducedMotion } from "../utils/ReducedMotion";
import { FLOOR_LAYER } from "./SceneLayers";
import type { FloorSeat } from "./StationScene";
import { CameraGlide, CameraView, showView, viewThrough } from "./floor/CameraGlide";
import { FloorKit, toScene } from "./floor/FloorKit";
import { FloorPeople } from "./floor/FloorPeople";
import { drawLevel } from "./floor/LevelView";
import type { FloorHandlers } from "./floor/WalkControls";
import { ElevatorCall } from "./floor/ElevatorCall";
import { ElevatorRide } from "./floor/ElevatorRide";
import { Seat, SeatMemory } from "./floor/SeatMemory";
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

/** The player's colour while nobody else can see them: one that stands out from the walls. */
const LOOK_ALONE = 1;
/** Seen from behind, a figure that goes slower than this, in metres a second, does not turn to where it goes. */
const TURNING_SPEED = 0.4;
/** How quickly it turns: the share of the difference that it makes up in a second. */
const TURN_RESPONSE = 9;
/** A button of the elevator that is farther away than this is too small for a finger, in metres. */
const EASY_TO_TOUCH = 1.5;

/** Nobody walks further than this in one frame, in metres. */
const LONGEST_STEP = 0.8;
const NOBODY: SharedFloor["visitors"] = new Map();

/** What the floor needs from the game it is part of. */
export interface FloorHost {
    /** The other players on the floor, or null on a site without a multiplayer service. */
    readonly sharedFloor: SharedFloor | null;
    /** Fetches a game's code, before its first table opens. It fails when the connection stays down. */
    loadGame(game: PlayableGame): Promise<void>;
    /** Builds the real table at a place on the floor. Returns what its player looks through, or null if it failed. */
    openTable(game: PlayableGame, mode: TableMode, seat: FloorSeat): Camera | null;
    closeTable(): void;
    reserveForCashier(onReserved: (remainingMs: number) => void, onRefused: () => void): void;
    openSettings(): void;
}

interface PlayableSeat extends Seat {
    readonly game: PlayableGame;
}

interface SeatAtTable extends PlayableSeat {
    /** What the player sees the real table through. */
    readonly camera: Camera;
}

/**
 * The casino floor, seen by someone standing in it. It stays in place round a table that the player sits at, and
 * shares its scene with it, so `dispose` must remove everything it added.
 */
export class CasinoFloorScene {
    private readonly building = casinoBuilding(CASINO_LEVELS);
    private view: ReturnType<typeof drawLevel>;
    private ride: { doors: ElevatorRide; destination: CasinoLevel } | null = null;
    private opening: ElevatorRide | null = null;
    /** The player on their way to press a button in the elevator. */
    private call: ElevatorCall | null = null;

    private readonly kit: FloorKit;
    private readonly camera: UniversalCamera;
    private readonly marker: WalkMarker;
    private readonly seatMemory: SeatMemory;
    private readonly people: FloorPeople;
    /** Whether the player wants to see their own figure from behind. */
    private wantsBehind = false;
    /** The way that their figure faces: ahead for their own eyes, and where they walk when they see it from behind. */
    private facing = 0;
    private lastPlace: FloorPoint = { x: 0, z: 0 };
    /** What a player on their feet sees from. */
    private standing: { position: FloorPoint; height: number; isInOwnHead: boolean };
    private panels!: FloorUI;
    /** The floor map or a game's rules. Null while neither is open. */
    private dialog: { close(): void } | null = null;
    private roomName = "";
    /** Where the player first stood. The play-money notice stays up until they walk on. */
    private firstRoomName: string | null = null;
    /** The station the player could sit down at. */
    private nearby: FloorStation | null = null;
    /** Where the player sits, or is about to. Null while they are on their feet. */
    private seat: SeatAtTable | null = null;
    /** The seat a player on their feet has asked for, until its game's code is here. */
    private awaited: PlayableSeat | null = null;
    private glide: CameraGlide | null = null;
    private reservation: { seat: Seat; until: number } | null = null;

    constructor(
        scene: Scene,
        private readonly hud: HudHost,
        private readonly host: FloorHost,
    ) {
        this.kit = new FloorKit(scene);
        const page = Color3.FromHexString(Theme.color.page);
        scene.clearColor = new Color4(page.r, page.g, page.b, 1);

        this.marker = new WalkMarker(this.kit);
        this.camera = this.createCamera(scene);
        this.seatMemory = new SeatMemory(
            new KeyValueStorage("dsCasino_", () => window.sessionStorage),
            this.building.stations,
        );
        const linked = findGame(this.building, takeLinkedGame());
        const seat = this.findSeatToResume(linked !== null);
        const station = seat?.station ?? linked;
        const main = this.building.levels[0];
        const destination = station ? this.building.levelOf(station) : main;
        this.standing = { position: main.layout.spawn.position, height: EYE_HEIGHT, isInOwnHead: true };
        this.people = new FloorPeople(this.kit, prefersReducedMotion);
        this.view =
            (destination !== main ? this.draw(destination) : null) ??
            drawLevel(this.camera, () => this.standing, this.building.levels, main, this.handlers);
        this.kit.own({ dispose: () => this.view.dispose() });
        const observer = scene.onBeforeRenderObservable.add(() => {
            this.update(Math.min(scene.getEngine().getDeltaTime(), MAX_STEP_MS) / 1000);
        });
        this.kit.own({ dispose: () => scene.onBeforeRenderObservable.remove(observer) });
        this.openPanels();

        if (station !== null) {
            const resume = () => this.goTo(station, seat?.mode ?? (isPlayable(station.kind) ? "solo" : null), 0);
            if (this.view.level === destination) {
                resume();
            } else {
                this.noticeSurroundings();
                this.offerFloorRetry(destination, resume);
            }
        } else if (!prefersReducedMotion()) {
            this.view.showDoors(0);
            const entrance = this.view;
            scene.executeWhenReady(() => {
                if (this.view === entrance && this.seat === null && this.awaited === null && !this.ride) {
                    this.opening = new ElevatorRide(this.building.levels.indexOf(entrance.level));
                }
            });
        }
        this.update(0);
    }

    /**
     * A seat the player was in when the page closed, so that a round under way carries on. Someone who followed a
     * link to a game goes there instead, unless they could have a bet on the table.
     */
    private findSeatToResume(isLinked: boolean): Seat | null {
        const seat = this.seatMemory.recall();
        if (seat?.mode === "online" && getMultiplayerServiceUrl() !== null) {
            return seat;
        }
        const gameState = GameStorage.loadGameState().gameState ?? GameState.Initial;
        if (isLinked && !isHandUnderWay(gameState)) {
            return null;
        }
        if (seat?.mode === "solo" && (!isLinked || seat.station.kind === "blackjack")) {
            return seat;
        }
        const station = findGame(this.building, "blackjack");
        return gameState !== GameState.Initial && station !== null ? { station, mode: "solo" } : null;
    }

    public get walker(): FloorWalker {
        return this.view.walker;
    }

    private get layout(): FloorLayout {
        return this.view.level.layout;
    }

    private draw(level: CasinoLevel): ReturnType<typeof drawLevel> | null {
        try {
            return drawLevel(this.camera, () => this.standing, this.building.levels, level, this.handlers);
        } catch (error) {
            Logger.error(`[CasinoFloorScene] Could not open ${level.name}`, error);
            return null;
        }
    }

    private readonly handlers: FloorHandlers = {
        touch: (eyes, across, up, isExact) => this.touchPanel(eyes, across, up, isExact),
        /** Sits down at the table that the player looks at, or walks up to it first. */
        use: ({ station, destination }) => {
            if (station === null) {
                return;
            }
            if (station === this.nearby) {
                this.panels.takeOffer();
            } else {
                this.walker.walkTo(destination);
            }
        },
    };

    private get isInElevator(): boolean {
        return outlineContains(this.view.door.room.outline, this.walker.position);
    }

    /** Presses the button that somebody points at in the elevator, or walks them up to the panel to choose one. */
    private touchPanel(eyes: Eyes, across: number, up: number, isExact: boolean): boolean {
        const { view, building } = this;
        const touch = this.isInElevator ? touchOfPanel(view.panel, building.levels.length, eyes, across, up) : null;
        if (touch === null) {
            return false;
        }
        if (touch.floor === null || (!isExact && touch.distance > EASY_TO_TOUCH)) {
            this.walker.walkTo(placeToSee(view.panel));
        } else {
            this.callFloor(building.levels[touch.floor]);
        }
        return true;
    }

    /** Walks the player up to the panel, where their hand presses the button of a floor. */
    private callFloor(level: CasinoLevel): void {
        if (this.awaited || this.ride || this.call || !this.isInElevator) {
            return;
        }
        const { controls, panel } = this.view;
        const { levels } = this.building;
        controls.holdStill(true);
        this.call = new ElevatorCall(this.walker, panel, levels.length, levels.indexOf(level), EYE_HEIGHT);
    }

    /** Has the player leave the button alone, because they do something else. */
    private dropCall(): void {
        if (this.call !== null) {
            this.view.display.pushButton(this.call.floor, 0);
            this.view.display.showCall(null);
            this.view.controls.holdStill(false);
            this.call = null;
        }
    }

    private stepCall(seconds: number, call: ElevatorCall): void {
        const { display, level: here, controls } = this.view;
        const { floor } = call;
        const level = this.building.levels[floor];
        const canGo = level !== here && hasGames(level.layout);
        const isDone = call.step(seconds, prefersReducedMotion());
        display.pushButton(floor, isDone ? 0 : call.depth);
        if (canGo && call.depth > 0) {
            display.showCall(floor);
        }
        if (!isDone) {
            return;
        }
        this.call = null;
        if (canGo) {
            this.startRide(level);
            return;
        }
        controls.holdStill(false);
        announce(level === here ? `This is ${level.name}.` : `${level.name}. ${COMING_SOON}.`);
    }

    private changeView(next: ReturnType<typeof drawLevel>): void {
        if (next === this.view) return;
        this.view.dispose();
        this.view = next;
        this.roomName = "";
        this.showNearby(null);
    }

    private openElevator(): void {
        if (this.awaited || this.call || !this.isInElevator) return;
        this.openDialog((close) =>
            openElevatorPanel(this.building.levels, this.view.level, (level) => this.callFloor(level), close),
        );
    }

    private startRide(level: CasinoLevel): void {
        this.opening = null;
        this.hud.setVisible(false);
        this.marker.update(null, 0);
        this.waitForDoors();
        const { levels } = this.building;
        const [from, to] = [this.view.level, level].map((stop) => levels.indexOf(stop));
        this.view.display.showCall(to);
        announce(`Going to ${level.name}.`);
        const changeFloor = (): boolean => {
            const { door, walker } = this.view;
            const { position: point, heading, pitch } = walker;
            const next = this.draw(level);
            if (next === null) {
                return false;
            }
            const spot = sameSpotInCar(door, next.door, { point, heading });
            this.changeView(next);
            next.walker.standAt(spot.point, spot.heading);
            next.walker.look(0, pitch);
            this.facing += turnBetween(heading, spot.heading);
            this.lastPlace = spot.point;
            next.showDoors(0);
            next.display.showCall(to);
            this.waitForDoors();
            this.lookFromStanding();
            return true;
        };
        this.ride = { destination: level, doors: new ElevatorRide({ from, to, changeFloor }) };
    }

    /** Has the player step back into the middle of the car with their eyes on the doors. They may look round meanwhile. */
    private waitForDoors(): void {
        const { position, heading } = this.layout.spawn;
        this.view.controls.holdStill(true);
        this.walker.walkTo({ point: position, heading, pitch: 0, isFacingFirst: true });
    }

    private showCar(open: number, floor: number): void {
        this.view.showDoors(open);
        this.view.display.showFloor(floor);
    }

    private offerFloorRetry(level: CasinoLevel, retry: () => void): void {
        ConfirmDialog.show(
            this.hud.root,
            {
                title: "Elevator",
                message: `${level.name} could not be opened. You are still on ${this.view.level.name}.`,
                confirmLabel: "Try Again",
                isDestructive: false,
            },
            retry,
        );
    }

    private openPanels(): void {
        const panels = new FloorUI(
            this.hud.root,
            () => this.host.openSettings(),
            () => this.openMap((go) => go()),
            () => this.openElevator(),
            () => this.changeEyes(),
        );
        panels.showView(this.wantsBehind);
        this.panels = panels;
        this.hud.attach({
            handleKey: (press) => panels.handleKey(press) || this.view.controls.handleKey(press),
            getTableMessage: () => null,
            applyUIScale: () => undefined,
        });
    }

    private changeEyes(): void {
        this.wantsBehind = !this.wantsBehind;
        this.panels.showView(this.wantsBehind);
        announce(this.wantsBehind ? "You see yourself from behind." : "You see with your own eyes.");
    }

    private closePanels(): void {
        this.dialog?.close();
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
        this.move(seconds);
        this.showPeople(seconds);
    }

    /** Draws the player's own figure and everybody else on this floor. */
    private showPeople(seconds: number): void {
        const { walker, seat } = this;
        this.turnFigure(seconds);
        const isStanding = seat === null && this.glide === null;
        const eyes = isStanding ? this.standing.position : walker.position;
        this.people.step(
            seconds,
            { index: this.building.levels.indexOf(this.view.level), layout: this.layout },
            {
                place: { point: walker.position, heading: this.facing },
                look: this.host.sharedFloor?.ownLook ?? LOOK_ALONE,
                shown: !isStanding ? "hidden" : this.standing.isInOwnHead ? "from-inside" : "whole",
                pointsAt: this.call?.pointsAt ?? null,
            },
            this.host.sharedFloor?.visitors ?? NOBODY,
            { point: eyes, heading: isStanding ? walker.heading : null },
            seat?.station.id ?? null,
        );
    }

    /** Seen from behind, a figure turns to where it walks, and stays as it is while the camera goes round it. */
    private turnFigure(seconds: number): void {
        const { position, heading } = this.walker;
        const [x, z] = [position.x - this.lastPlace.x, position.z - this.lastPlace.z];
        this.lastPlace = position;
        const step = Math.hypot(x, z);
        // With reduced motion, and from the floor map, players stand elsewhere at once.
        if (this.standing.isInOwnHead || this.seat !== null || step > LONGEST_STEP) {
            this.facing = heading;
        } else if (step > TURNING_SPEED * seconds) {
            const share = 1 - Math.exp(-TURN_RESPONSE * seconds);
            this.facing += turnBetween(this.facing, Math.atan2(x, z)) * share;
        }
    }

    private move(seconds: number): void {
        if (this.ride) {
            const ride = this.ride;
            this.view.controls.step(seconds, []);
            this.lookFromStanding(seconds);
            const show = (open: number, floor: number): void => {
                this.showCar(open, floor);
                if (open > 0 && floor === this.building.levels.indexOf(ride.destination)) {
                    // The light goes out on arrival, as the doors begin to open.
                    this.view.display.showCall(null);
                }
            };
            if (ride.doors.step(seconds, prefersReducedMotion(), show)) {
                this.ride = null;
                this.view.display.showCall(null);
                this.view.controls.holdStill(false);
                this.hud.setVisible(true);
                this.noticeSurroundings();
                if (ride.destination !== this.view.level) {
                    this.offerFloorRetry(ride.destination, () => this.startRide(ride.destination));
                }
            }
            return;
        }
        if (
            this.opening &&
            this.opening.step(seconds, prefersReducedMotion(), (open, floor) => this.showCar(open, floor))
        ) {
            this.opening = null;
        }
        if (this.glide !== null) {
            this.glide.step(this.camera, seconds);
            return;
        }
        if (this.seat !== null) {
            const { station, camera } = this.seat;
            this.clearSightOf(station, camera.globalPosition.y);
            return;
        }
        if (this.reservation && this.reservation.until <= Date.now()) {
            this.reservation = null;
            this.seatMemory.forget();
        }
        this.view.controls.step(seconds, this.panels.prompts);
        if (this.call !== null) {
            this.stepCall(seconds, this.call);
        }
        if (this.ride !== null) {
            return;
        }
        this.lookFromStanding(seconds);
        const level = this.building.levels.indexOf(this.view.level);
        this.host.sharedFloor?.reportPlace(this.walker.position, this.facing, level);
        this.marker.update(this.walker.target, seconds);
        if (this.awaited === null) {
            this.noticeSurroundings();
        }
    }

    private lookFromStanding(seconds = 0): CameraView {
        const { position: feet, heading, pitch } = this.walker;
        const behind = this.wantsBehind ? this.view.behind.placeBehind(feet, heading, seconds) : null;
        this.standing = {
            position: behind ?? feet,
            height: behind === null ? EYE_HEIGHT : BEHIND_HEIGHT,
            isInOwnHead: behind === null,
        };
        const { position, height } = this.standing;
        this.camera.position.set(toScene(position.x), toScene(height), toScene(position.z));
        this.camera.rotationQuaternion = Quaternion.RotationYawPitchRoll(heading, pitch, 0);
        this.camera.unfreezeProjectionMatrix();
        return viewThrough(this.camera);
    }

    /** Says which room the player walks into, and shows the station they stop at. */
    private noticeSurroundings(): void {
        const { position, heading, target } = this.walker;
        const news: string[] = [];
        const room = this.layout.rooms.find(({ outline }) => outlineContains(outline, position));
        if (room !== undefined && room.name !== this.roomName) {
            news.push(`${room.name}.`);
            const inside = room === this.view.door.room;
            this.panels.showElevator(inside);
            if (inside) news.push(`${this.view.level.name}. Press E for the elevator.`);
            if (this.firstRoomName === null) {
                this.firstRoomName = room.name;
                news.push(...PLAY_MONEY_NOTICE, "Press M for the floor map.");
            }
            this.roomName = room.name;
            this.panels.showNotice(room.name === this.firstRoomName);
        }
        // Someone on their way to one table should not be offered every table they pass.
        const nearby = target === null ? findStationInReach(this.layout, position, heading) : null;
        if (nearby !== this.nearby) {
            const offer = this.showNearby(nearby);
            if (offer !== null) {
                news.push(describeOffer(offer));
            }
        }
        if (news.length > 0) {
            announce(news.join(" "));
        }
    }

    /** Puts up the sign of the station in front of the player, or takes it down. */
    private showNearby(nearby: FloorStation | null): StationOffer | null {
        this.nearby = nearby;
        const offer = nearby && this.offerOf(nearby, (mode) => this.sitDown({ station: nearby, mode }));
        this.panels.showOffer(offer);
        return offer;
    }

    private offerOf(station: FloorStation, sit: (mode: TableMode) => void): StationOffer {
        const name = stationName(station);
        const { description } = STATION_KINDS[station.kind];
        if (station.kind === "concierge") {
            return { name, description, actionLabel: "Open Cashier", onSitDown: () => this.showCashier() };
        }
        const rules = gameRules(station.kind, new CasinoWalletStorage().loadRules(station.kind));
        const onShowRules =
            rules === null ? undefined : () => this.openDialog((onClose) => openGameRules(name, rules, onClose));
        if (!isPlayable(station.kind)) {
            return { name, description, onShowRules };
        }
        return {
            name,
            description,
            onShowRules,
            onSitDown: () => sit("solo"),
            onJoinOnline:
                hasOnlineTables(station.kind) && getMultiplayerServiceUrl() !== null ? () => sit("online") : undefined,
        };
    }

    private showCashier(): void {
        const hold = this.reservation;
        this.openDialog((close) =>
            openCashier(
                close,
                hold && { until: hold.until, returnToTable: () => this.goTo(hold.seat.station, hold.seat.mode, 0) },
            ),
        );
    }

    private visitCashier(seat: SeatAtTable, station: FloorStation): void {
        const visit = (remainingMs: number): void => {
            if (this.seat !== seat) return;
            this.reservation = { seat: { station: seat.station, mode: seat.mode }, until: Date.now() + remainingMs };
            this.goTo(station, null, undefined, null, () => this.showCashier());
        };
        const refuse = (): void => {
            if (this.seat !== seat) return;
            ConfirmDialog.show(
                this.hud.root,
                {
                    title: "Cashier",
                    message: "Visit between bets when the table is connected.",
                    confirmLabel: "OK",
                    isDestructive: false,
                },
                () => undefined,
            );
        };
        this.host.reserveForCashier(visit, refuse);
    }

    /** Keeps the player where they are for as long as a dialog is open. */
    private openDialog(open: (onClose: () => void) => { close(): void }): void {
        this.dropCall();
        this.view.controls.setEnabled(false);
        this.walker.stop();
        this.dialog = open(() => {
            this.dialog = null;
            this.view.controls.setEnabled(this.seat === null && this.awaited === null);
        });
    }

    /** Lists every station to go to at once. `leave` first gets the player away from where they are. */
    private openMap(leave: (go: () => void) => void): void {
        const { seat } = this;
        const here = seat?.station ?? this.nearby;
        const directory = this.building.directory;
        const hasGame = ({ entries }: DirectoryRoom): boolean =>
            entries.some(({ station }) => isPlayable(station.kind));
        // Rooms with something to play come first, so that nobody has to scroll to a game.
        const inOrder = [...directory.filter(hasGame), ...directory.filter((room) => !hasGame(room))];
        const rooms = inOrder.map(({ name, entries }) => ({
            name,
            stations: entries.map((entry) => {
                const { station } = entry;
                const go = (mode: TableMode | null): void => {
                    if (seat?.mode === "online" && station.kind === "concierge") {
                        this.visitCashier(seat, station);
                    } else if (seat?.station !== station || seat.mode !== mode) {
                        leave(() => this.goTo(station, mode));
                    }
                };
                return {
                    ...this.offerOf(station, go),
                    ...(station.kind === "concierge"
                        ? { onSitDown: () => go(null), actionLabel: "Visit Cashier" }
                        : {}),
                    name: entry.name,
                    isHere: station === here,
                    describeSeats: () => this.describeSeats(station),
                    onVisit: () => go(null),
                };
            }),
        }));
        this.openDialog((onClose) => {
            const map = new FloorMapMenu(rooms, () => {
                stopUpdates?.();
                onClose();
            });
            const stopUpdates = this.host.sharedFloor?.onActivityChange(() => map.updateSeats());
            return map;
        });
    }

    private describeSeats({ id }: FloorStation): string | null {
        const activity = this.host.sharedFloor?.getActivity(id) ?? null;
        return activity && `${activity.seatedCount} of ${activity.maxSeats} seated`;
    }

    /** Takes the player straight to a station: into its seat if they chose how to play, or else in front of it. */
    private goTo(
        station: FloorStation,
        mode: TableMode | null,
        duration?: number,
        room: number | null = null,
        onVisit?: () => void,
    ): void {
        const level = this.building.levelOf(station);
        const next = level === this.view.level ? this.view : this.draw(level);
        if (!next) {
            this.offerFloorRetry(level, () => this.goTo(station, mode, duration, room, onVisit));
            return;
        }
        if (this.seat !== null) {
            this.leaveSeat(this.seat);
        }
        this.changeView(next);
        this.opening = null;
        this.view.showDoors(1);
        this.awaited = null;
        this.view.controls.setEnabled(true);
        this.walker.standAt(station.approach, station.heading);
        if (mode !== null) {
            this.sitDown({ station, mode, room }, duration);
        } else {
            onVisit?.();
        }
    }

    /** Takes a player who did not get the seat they asked for to the one that the server offers instead. */
    private handleRefusal({ station }: Seat, { reason, offer }: SeatRefusal): void {
        const offered = this.building.stations.find(({ id }) => id === offer?.stationId);
        if (offer === null || offered === undefined) {
            return;
        }
        const go = (): void => this.goTo(offered, "online", undefined, offer.room);
        const entries = this.building.directory.flatMap((room) => room.entries);
        const name = entries.find(({ station }) => station === offered)?.name ?? stationName(offered);
        if (reason === "seated_elsewhere") {
            // They could have a hand under way there, so there is no time to ask.
            announce(`You still have a seat at ${name}.`);
            go();
            return;
        }
        ConfirmDialog.show(
            this.hud.root,
            {
                title: "Table full",
                message:
                    offered === station
                        ? "Every seat here is taken. Another group of players has a seat for you at the same table."
                        : `Every seat here is taken. There is one for you at ${name}.`,
                confirmLabel: "Sit There",
                isDestructive: false,
            },
            go,
        );
    }

    /** Sits the player down as soon as the game's code is here. Until then they stand still in front of it. */
    private sitDown({ station, mode, room = null }: Seat, duration = glideTime()): void {
        const { kind: game } = station;
        if (!isPlayable(game)) {
            return;
        }
        const seat: PlayableSeat = { station, mode, room, game };
        this.panels.showElevator(false);
        this.awaited = seat;
        this.view.controls.setEnabled(false);
        this.walker.stop();
        this.marker.update(null, 0);
        this.showNearby(null);
        announce(`Opening ${stationName(station)}.`);
        void this.host.loadGame(game).then(
            () => {
                if (this.awaited === seat) {
                    this.closePanels();
                    this.awaited = null;
                    this.openTable(seat, this.lookFromStanding(), duration);
                }
            },
            (error) => {
                Logger.error(`[CasinoFloorScene] The code for ${game} did not load:`, error);
                if (this.awaited === seat) {
                    this.awaited = null;
                    this.view.controls.setEnabled(true);
                    // Puts the sign back first, or its news would take the place of the dialog's.
                    this.noticeSurroundings();
                    this.offerRetry(seat, duration);
                }
            },
        );
    }

    private offerRetry(seat: Seat, duration: number): void {
        const name = stationName(seat.station);
        ConfirmDialog.show(
            this.hud.root,
            {
                title: "Not here yet",
                message: `${name} could not be loaded. Check your connection, then try again.`,
                confirmLabel: "Try Again",
                isDestructive: false,
            },
            () => this.sitDown(seat, duration),
        );
    }

    /** Puts the real table in place, and moves the camera from a view to the one its player has. */
    private openTable(seat: PlayableSeat, from: CameraView, duration: number): void {
        const { station, mode, room = null, game } = seat;
        const camera = this.host.openTable(game, mode, {
            placement: placeTable(station),
            place: { stationId: station.id, room },
            onRefused: (refusal) => {
                if (this.seat?.camera === camera) {
                    this.handleRefusal(seat, refusal);
                }
            },
            onStandUp: () => this.standUp(),
            openMap: (leave) => this.openMap(leave),
            closeMap: () => this.dialog?.close(),
            onPlaySolo: () => this.playSolo(),
        });
        if (camera === null) {
            return;
        }
        this.seat = { ...seat, camera };
        this.host.sharedFloor?.reportSeat(station.id);
        this.reservation = null;
        this.seatMemory.remember(seat);
        this.hud.setVisible(false);
        // Until the table can be drawn, its stand-in keeps the place from looking empty.
        this.camera.getScene().executeWhenReady(() => {
            if (this.seat?.camera !== camera) {
                return;
            }
            this.view.standIns.setShown(station.id, "table", false);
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
        // The camera can still be on its way to a table that turned the player away.
        if (this.glide !== null) {
            this.glide = null;
            this.hud.setVisible(true);
        }
        this.view.standIns.setShown(station.id, "surroundings", true);
        this.view.standIns.setShown(station.id, "stools", true);
        showView(this.camera, from);
        this.camera.getScene().activeCamera = this.camera;
        this.view.standIns.setShown(station.id, "table", true);
        this.host.closeTable();
        return from;
    }

    /** Gets the player up, with the camera still where they were looking from. */
    private leaveSeat(seat: SeatAtTable): CameraView {
        const from = this.closeTable(seat);
        this.host.sharedFloor?.reportSeat(null);
        if (!this.reservation) this.seatMemory.forget();
        this.openPanels();
        this.nearby = null;
        return from;
    }

    private playSolo(): void {
        if (this.seat !== null) {
            const { station, game } = this.seat;
            this.openTable({ station, game, mode: "solo" }, this.closeTable(this.seat), glideTime());
        }
    }

    private standUp(): void {
        if (this.seat === null) {
            return;
        }
        const { station } = this.seat;
        const from = this.leaveSeat(this.seat);
        this.walker.standAt(station.approach, station.heading);
        this.hud.setVisible(false);
        this.startGlide(
            station,
            from,
            () => this.lookFromStanding(),
            glideTime(),
            () => {
                this.view.controls.setEnabled(true);
            },
        );
    }

    /** Takes away what hangs over a table while the player looks down at it, at some tables only now and then. */
    private clearSightOf(station: FloorStation, height: number): void {
        const isBelowLamp = height <= toScene(LOOKING_DOWN_HEIGHT);
        const { seats = "row", space } = STATION_KINDS[station.kind];
        this.view.standIns.setShown(station.id, "surroundings", isBelowLamp);
        // Behind a card table sit its own players, on stools that it brings along.
        const bringsStools = seats === "row" && space.shape === "table";
        this.view.standIns.setShown(station.id, "stools", isBelowLamp && !(bringsStools && this.seat !== null));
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
            this.clearSightOf(station, camera.position.y);
            if (hasArrived) {
                this.glide = null;
                this.hud.setVisible(true);
                onArrive();
            }
        });
    }

    public dispose(): void {
        this.awaited = null;
        this.closePanels();
        this.kit.dispose();
    }
}

/** The game that the page's link asks for. A link works once, so that reloading does not leave a table again. */
function takeLinkedGame(): string | null {
    const url = new URL(window.location.href);
    const game = url.searchParams.get("game");
    if (game !== null) {
        url.searchParams.delete("game");
        window.history.replaceState(window.history.state, "", url);
    }
    return game;
}

function glideTime(): number {
    return prefersReducedMotion() ? 0 : GLIDE_TIME;
}
