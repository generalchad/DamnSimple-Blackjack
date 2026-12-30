// src/Constants.ts

// --- Graphics Quality ---
/** Defines quality settings for rendering and textures. */
export const QualitySettings = {
    Low: { name: "Low", textureSize: 256, tableStatusParticles: "off" as const },
    Medium: { name: "Medium", textureSize: 512, tableStatusParticles: "reduced" as const },
    High: { name: "High", textureSize: 1024, tableStatusParticles: "full" as const },
    Ultra: { name: "Ultra", textureSize: 2048, tableStatusParticles: "full" as const },
};
export type QualityLevel = keyof typeof QualitySettings;
export type TableStatusParticleMode = (typeof QualitySettings)[QualityLevel]["tableStatusParticles"];
export const DEFAULT_QUALITY_LEVEL: QualityLevel = "Medium";

// --- UI Scale ---
/** Defines UI scale settings. The scale factor is applied to GUI textures. */
export const UIScaleSettings = {
    Small: { name: "Small", scale: 0.8 },
    Normal: { name: "Normal", scale: 1.0 },
    Large: { name: "Large", scale: 1.2 },
    ExtraLarge: { name: "X-Large", scale: 1.4 },
};
export type UIScaleLevel = keyof typeof UIScaleSettings;
export const DEFAULT_UI_SCALE_LEVEL: UIScaleLevel = "Normal";

// --- Mouse Speed ---
/** How far the mouse turns the player's head, as a share of the usual. */
export const MouseSpeedSettings = {
    Slow: { name: "Slow", scale: 0.55 },
    Normal: { name: "Normal", scale: 1 },
    Fast: { name: "Fast", scale: 1.7 },
};
export type MouseSpeedLevel = keyof typeof MouseSpeedSettings;
export const DEFAULT_MOUSE_SPEED_LEVEL: MouseSpeedLevel = "Normal";

// --- UI Rendering ---
/** Said before anyone can bet. One sentence to a line. */
export const PLAY_MONEY_NOTICE: readonly string[] = ["Play money only.", "No real gambling."];
export const OUT_OF_CHIPS_ADVICE = "Out of chips. Use Reset Funds in Settings.";
export const UI_IDEAL_WIDTH = 1920;
export const UI_IDEAL_HEIGHT = 1080;
/**
 * How far above the middle of the screen the welcome sign sits, so its WELCOME discs cover the
 * name printed on the felt instead of showing it twice. A share of the screen height, as above.
 */
export const UI_WELCOME_SIGN_OFFSET = "-5%";

// --- Game Rules ---
export const DEFAULT_FUNDS = 1000;
export const MIN_BET = 10;
export const DEFAULT_BET = 10; // Added for BettingUI default
export const INSURANCE_BET_RATIO = 0.5; // Insurance costs 50% of the original bet
export const INSURANCE_PAYOUT_RATIO = 2; // Insurance pays 2:1 (meaning player gets original insurance bet + 2x that bet back)
export const DEALER_STAND_SCORE = 17; // Dealer stands on 17 or more
export const DEALER_HITS_SOFT_17 = false; // Dealer stands on soft 17 (Ace + 6)
export const BLACKJACK_PAYOUT_RATIO = 1.5; // Natural blackjack pays 3:2 (stake + 1.5x stake)
export const SPLIT_ACES_BLACKJACK_PAYOUT_RATIO = 1.0; // 21 from split Aces pays 1:1 (not 3:2)
export const ALLOW_DOUBLE_AFTER_SPLIT = true; // Player may double down after splitting
export const ALLOW_RESPLIT_ACES = false; // Aces may not be re-split
export const MIN_CARDS_BEFORE_SHUFFLE = 15; // Example value, adjust as needed
export const MAX_SPLIT_HANDS = 4; // Maximum number of hands a player can have after splits

// *** NEW CONSTANTS FOR NUMBER OF DECKS ***
export const DEFAULT_NUM_DECKS = 6;
export const MIN_NUM_DECKS = 1;
export const MAX_NUM_DECKS = 8;

// --- Layout Positions (Z-axis is depth from camera) ---
const PLAYER_HAND_Z = 2.2;
const DEALER_HAND_Z = -2.2;
const DECK_POSITION_X = 4.0;
// Level with the dealer's hand. Further back, the top-down camera cuts the deck off at the screen edge.
const DECK_POSITION_Z = -2.05;
const CARD_Y_POS = 0.05; // How high cards sit off the table surface
// How much each card left in the shoe adds to the deck's height. Far thinner than CARD_DEPTH on
// purpose: at CARD_DEPTH a six-deck shoe would stand six table units tall under the camera.
const DECK_CARD_THICKNESS = 0.0016;

// --- Table Layout (scene units from the middle of the table top; -Z is the dealer side) ---
export const FELT_WIDTH = 16;
export const FELT_DEPTH = 10;
export const TABLE_ARC_CENTRE_Z = -3.0;
export const SPOT_ARC_RADIUS = PLAYER_HAND_Z - TABLE_ARC_CENTRE_Z;
export const SPOT_COUNT = 7;
export const SPOT_ANGLE_STEP = (16 * Math.PI) / 180;
export const SPOT_RADIUS = 0.5;
export const INSURANCE_BAND_INNER_RADIUS = SPOT_ARC_RADIUS - 1.0;
export const INSURANCE_BAND_OUTER_RADIUS = SPOT_ARC_RADIUS - 0.8;
export const INSURANCE_TEXT_RADIUS = SPOT_ARC_RADIUS - 0.9;
export const PAYOUT_ARC_RADIUS = SPOT_ARC_RADIUS - 2.35;
export const DEALER_RULE_ARC_RADIUS = SPOT_ARC_RADIUS - 2.85;
export const TABLE_STATUS_INNER_RADIUS = PAYOUT_ARC_RADIUS + 0.17;
export const TABLE_STATUS_OUTER_RADIUS = INSURANCE_BAND_INNER_RADIUS - 0.04;
export const TABLE_STATUS_TEXT_RADIUS = 3.62;
export const TABLE_STATUS_HALF_ANGLE = (44 * Math.PI) / 180;
/** Sits strictly above the felt (0) and below chip stacks (0.002) and cards (0.05). */
export const TABLE_STATUS_Y = 0.001;
export const LEGEND_ARC_MIN_Z = -1.2;
// Close enough to the player's spot that the camera shows the armrest's curve below the cards.
export const RAIL_INNER_RADIUS = SPOT_ARC_RADIUS + 0.95;
/** Where the walnut lip ends and the padded leather armrest begins. */
export const RAIL_PAD_RADIUS = RAIL_INNER_RADIUS + 0.16;
export const RAIL_OUTER_RADIUS = RAIL_INNER_RADIUS + 0.85;
export const RAIL_LIP_HEIGHT = 0.07;
export const RAIL_PAD_HEIGHT = 0.22;
export const RAIL_STUD_COUNT = 41;
export const RAIL_STUD_HALF_ANGLE = (86 * Math.PI) / 180;
export const RAIL_STUD_DIAMETER = 0.07;
export const DEALER_EDGE_Z = -3.2;
export const DEALER_EDGE_DEPTH = 0.5;
export const DEALER_EDGE_HEIGHT = 0.12;
/** The rail runs round until it meets the middle of the dealer's edge. */
export const RAIL_HALF_ANGLE = Math.acos((DEALER_EDGE_Z - TABLE_ARC_CENTRE_Z) / RAIL_OUTER_RADIUS);
/** The room's floor, far enough below the table top that the table reads as standing on it. */
export const FLOOR_Y = -0.6;
/** A casino chip is about six tenths of a card wide and a twentieth of one thick. */
export const CHIP_DIAMETER = 0.56;
export const CHIP_THICKNESS = 0.05;
export const CHIP_TRAY_WIDTH = 4.2;
export const CHIP_TRAY_DEPTH = 0.55;
export const CHIP_TRAY_Z = -3.2;
// Taller than the dealer's edge it stands on, or the edge would hide it.
export const CHIP_TRAY_HEIGHT = 0.18;
export const DISCARD_TRAY_WIDTH = 1.1;
export const DISCARD_TRAY_DEPTH = 1.5;
export const DISCARD_TRAY_HEIGHT = 0.05;

// --- Card Visuals & Spacing ---
const CARD_SCALE = 1.0; // Default scale for cards
const CARD_ASPECT_RATIO = 1.4; // Height / Width
const CARD_WIDTH = 1.0 * CARD_SCALE;
const CARD_HEIGHT = CARD_WIDTH * CARD_ASPECT_RATIO;
const CARD_DEPTH = 0.02 * CARD_SCALE; // Thickness scales too
const CARD_CORNER_RADIUS = 0.08 * CARD_SCALE; // Rounded corners scale
const CARD_SPACING = CARD_WIDTH + 0.15; // Horizontal space between cards in hand (used for Dealer)

// --- Player Hand Specific Layout ---
const PLAYER_CARD_STACK_X_OFFSET = CARD_WIDTH * 0.3; // Horizontal overlap, shows ~30% of card face. Used for player hand centering.
const PLAYER_CARD_STACK_Y_OFFSET = CARD_DEPTH * 5.0; // *** FIXED: Increased significantly for a larger safety margin to prevent z-fighting.

// --- Split Hand Visuals ---
// Waiting hands sit inside the armrest's curve, level with the active hand.
const SPLIT_WAITING_HAND_X = 2.9; // X position for the rightmost waiting split hand (anchor point)
const SPLIT_WAITING_HAND_Z = PLAYER_HAND_Z - 0.47;
const SPLIT_WAITING_HAND_SCALE = 0.59; // Scale factor for miniaturized waiting hands
const SPLIT_CARD_ANIM_DURATION_MS = 300; // Animation duration for cards moving during split/rearrange

// --- Animation ---
const FPS = 60;
const DEAL_DURATION_MS = 520;
// Peak height of a dealt card above a straight slide. It must clear half a card's length,
// because the card turns over end to end at the top of the arc (DealMotion.test.ts checks this).
const DEAL_ARC_HEIGHT = 0.9;
const DEAL_SWING_RADIANS = 0.3; // How far a dealt card swings sideways in mid-air before it squares up
const REPOSITION_DURATION_MS = DEAL_DURATION_MS; // Cards already in the hand make room while the new one flies
const FLIP_DURATION_MS = 350;

/**
 * Defines common constants used throughout the application.
 */
export const Constants = {
    // Game Rules
    DEFAULT_FUNDS,
    MIN_BET,
    DEFAULT_BET,
    INSURANCE_BET_RATIO,
    INSURANCE_PAYOUT_RATIO,
    DEALER_STAND_SCORE,
    DEALER_HITS_SOFT_17,
    BLACKJACK_PAYOUT_RATIO,
    SPLIT_ACES_BLACKJACK_PAYOUT_RATIO,
    ALLOW_DOUBLE_AFTER_SPLIT,
    ALLOW_RESPLIT_ACES,
    MIN_CARDS_BEFORE_SHUFFLE,
    MAX_SPLIT_HANDS,
    DEFAULT_NUM_DECKS,
    MIN_NUM_DECKS,
    MAX_NUM_DECKS,

    // Layout
    PLAYER_HAND_Z,
    DEALER_HAND_Z,
    DECK_POSITION_X,
    DECK_POSITION_Z,
    CARD_Y_POS, // Y position of cards flat on table
    DECK_CARD_THICKNESS,

    // Card Visuals
    CARD_SCALE,
    CARD_ASPECT_RATIO,
    CARD_WIDTH,
    CARD_HEIGHT,
    CARD_DEPTH,
    CARD_CORNER_RADIUS,
    CARD_SPACING, // Used for Dealer hand

    // Player Hand Specific Layout
    PLAYER_CARD_STACK_X_OFFSET,
    PLAYER_CARD_STACK_Y_OFFSET,

    // Split Hand Visuals
    SPLIT_WAITING_HAND_X,
    SPLIT_WAITING_HAND_Z,
    SPLIT_WAITING_HAND_SCALE,
    SPLIT_CARD_ANIM_DURATION_MS,

    // Animation
    FPS,
    DEAL_DURATION_MS,
    DEAL_ARC_HEIGHT,
    DEAL_SWING_RADIANS,
    REPOSITION_DURATION_MS,
    FLIP_DURATION_MS,
};
