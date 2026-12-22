// src/scenes/LayoutConstants.ts
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Constants } from "../Constants";

// Pre-calculated Vector3 for the Deck's XZ position
export const DefaultDeckPositionXZ = new Vector3(
    Constants.DECK_POSITION_X,
    0, // Y is set dynamically based on table height + offsets
    Constants.DECK_POSITION_Z,
);
