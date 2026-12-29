/** The pockets by their place in a table's list: along the far side from the player's right, and then the near side. */
const NAMES = ["far right", "far middle", "far left", "near right", "near middle", "near left"];

export function nameOfPocket(pocket: number): string {
    return NAMES[pocket];
}
