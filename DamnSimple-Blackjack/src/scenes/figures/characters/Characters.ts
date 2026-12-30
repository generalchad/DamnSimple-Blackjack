import type { CharacterId } from "../../../casino/cast/Cast";
import type { FigureBuild } from "../Skeleton";
import type { Character } from "./Character";
import { REST } from "./CharacterBones";
import { CARD_SHARK } from "./people/CardShark";
import { HIGH_ROLLER } from "./people/HighRoller";
import { PIT_BOSS } from "./people/PitBoss";
import { RANCHER } from "./people/Rancher";
import { REGULAR } from "./people/Regular";
import { SONGBIRD } from "./people/Songbird";
import { TOURIST } from "./people/Tourist";

/** Everybody that a player can be. A mannequin has no body of its own to model. */
const CHARACTERS: Readonly<Record<Exclude<CharacterId, "mannequin">, Character>> = {
    "high-roller": HIGH_ROLLER,
    "pit-boss": PIT_BOSS,
    "card-shark": CARD_SHARK,
    songbird: SONGBIRD,
    rancher: RANCHER,
    regular: REGULAR,
    tourist: TOURIST,
};

/** Null for the mannequin. */
export function findCharacter(id: CharacterId): Character | null {
    return id === "mannequin" ? null : CHARACTERS[id];
}

/** How tall the models are before they are fitted to somebody's height. */
const MODEL_HEIGHT = REST.head.y + 0.146;

export function buildOf(character: Character | null): FigureBuild | null {
    return character && { size: character.height / MODEL_HEIGHT, girth: character.girth };
}
