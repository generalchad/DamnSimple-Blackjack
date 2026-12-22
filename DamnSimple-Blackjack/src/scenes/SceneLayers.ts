/**
 * The layer the casino floor is drawn on. Babylon puts every other mesh on all layers below this one. The floor
 * and a table standing on it share a scene, and each has lights that must not reach the other.
 */
export const FLOOR_LAYER = 0x10000000;
