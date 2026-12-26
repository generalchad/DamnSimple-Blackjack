import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { StationPlacement } from "../casino/floor/StationPlacement";
import type { QualityLevel } from "../Constants";
import type { SeatRefusal, WantedPlace } from "../online/FloorConnection";
import type { WayToFloor } from "../ui/GameUI";

/** A place at a station on the casino floor, which the player has already chosen to sit down at. */
export interface FloorSeat extends WayToFloor {
    readonly placement: StationPlacement;
    /** The online table that stands here. */
    readonly place: WantedPlace;
    /** The server kept the player from sitting down at it. */
    readonly onRefused: (refusal: SeatRefusal) => void;
    /** Swaps an online table for a solo one without getting up. */
    readonly onPlaySolo: () => void;
}

/** A game that a player sits at, whichever it is. `dispose` must remove everything it added to the scene and HUD. */
export interface StationScene {
    /** What the player sees the game through. */
    getCamera(): Camera;
    /** What Settings lists as the table's own rules, or null for a game that explains itself elsewhere. */
    getHouseRules(): readonly string[] | null;
    setCurrencySign(sign: string): void;
    applyGraphicsQualitySetting(level: QualityLevel): void;
    /** Puts the solo player's funds, in the game and in the save, back to the starting amount. */
    resetSoloFunds(): void;
    dispose(): void;
}
