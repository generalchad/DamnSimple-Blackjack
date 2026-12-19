import { Matrix, Nullable, Observer, Scene, Vector3 } from "@babylonjs/core";
import { Container, Control, Rectangle, StackPanel, TextBlock } from "@babylonjs/gui";
import { BaseUI } from "./BaseUI";
import { OnlineHudState, OnlineSeatBadge, TableSession } from "../game/TableSession";
import { GameResult } from "../game/GameState";
import { Constants, TABLE_ARC_CENTRE_Z } from "../Constants";
import {
    LOCAL_MAX_FAN_WIDTH,
    NEIGHBOR_MAX_FAN_WIDTH,
    SeatAnchor,
    computeSeatAnchor,
    mapServerSeatToVisualSlot,
    rotateXZ,
} from "../scenes/components/SeatArcLayout";
import { Theme } from "./Theme";

const SEAT_BADGE_WIDTH = 150;
const SEAT_BADGE_HEIGHT = 66;
const SEAT_BADGE_GAP = 6;
const ACTIVE_MARKER_PADDING = 10;
const SCREEN_MARGIN = 6;
const DEFAULT_MAX_SEATS = 7;
const STATUS_PILL_WIDTH = "94px";

interface SeatBadgeView {
    seatIndex: number;
    isLocal: boolean;
    anchor: SeatAnchor;
    panel: Rectangle;
    activeMarker: Rectangle;
    seatLabelText: TextBlock;
    statsText: TextBlock;
    statusPill: Rectangle;
    statusText: TextBlock;
    cardHalfHeight: number;
}

function clamp(value: number, min: number, max: number): number {
    const upper = Math.max(min, max);
    return Math.min(Math.max(value, min), upper);
}

function disableHitTesting(control: Control): void {
    control.isHitTestVisible = false;
    if (control instanceof Container) {
        for (const child of control.children) {
            disableHitTesting(child);
        }
    }
}

function formatSeatStats(seat: OnlineSeatBadge, currencySign: string): string {
    const parts: string[] = [];
    if (seat.betChips > 0) {
        parts.push(`${currencySign}${seat.betChips}`);
    }
    if (seat.score > 0) {
        const handCount = seat.handCount > 1 ? ` ×${seat.handCount}` : "";
        parts.push(`${seat.score}${handCount}`);
    }
    return parts.join(" · ");
}

function seatStatusLabel(seat: OnlineSeatBadge, phase: OnlineHudState["phase"], hasActed: boolean): string {
    if (seat.status === "disconnected") {
        return "Disconnected";
    }
    if (seat.isActing) {
        return "Acting";
    }
    if (seat.status === "leaving" || seat.status === "reserved" || seat.isSittingOut) {
        return "Away";
    }
    if (phase === "Betting") {
        if (seat.passedThisRound) {
            return "Passed";
        }
        if (seat.hasBetThisRound) {
            return "Waiting";
        }
        return "Betting";
    }
    if (seat.isBusted) {
        return "Bust";
    }
    if (seat.isBlackjack) {
        return "Blackjack";
    }
    if (phase === "PlayerTurns" && seat.activeHandResult !== null && seat.activeHandResult !== GameResult.InProgress) {
        return seat.activeHandResult === GameResult.PlayerBlackjack ? "Blackjack" : "Stood";
    }
    if (seat.passedThisRound) {
        return "Passed";
    }
    if (phase === "PlayerTurns" && hasActed) {
        return "Stood";
    }
    if (phase === "DealerTurn" || phase === "Settlement") {
        return "Stood";
    }
    return "Waiting";
}

function styleStatusPill(pill: Rectangle, text: TextBlock, status: string): void {
    if (status === "Bust" || status === "Disconnected") {
        pill.background = Theme.color.danger;
        pill.color = "transparent";
        pill.thickness = 0;
        text.color = Theme.color.onDanger;
    } else if (status === "Acting" || status === "Blackjack") {
        pill.background = Theme.color.accent;
        pill.color = "transparent";
        pill.thickness = 0;
        text.color = Theme.color.onAccent;
    } else {
        pill.background = Theme.color.surfaceRaised;
        pill.color = Theme.color.border;
        pill.thickness = 1;
        text.color = Theme.color.text;
    }
}

/**
 * Draws compact per-seat badges around the projected seat arc in online mode.
 * All badges ignore hit testing so they never intercept card taps.
 */
export class SeatHudUI extends BaseUI {
    private readonly session: TableSession;
    private readonly badges: SeatBadgeView[] = [];
    private readonly seatsActedThisRound = new Set<number>();
    private readonly layoutObserver: Nullable<Observer<Scene>>;
    private currencySign = "$";
    private badgeSignature = "";
    private disposed = false;

    public constructor(scene: Scene, session: TableSession) {
        super(scene, "SeatHudUI");
        this.session = session;
        this.layoutObserver = scene.onBeforeRenderObservable.add(() => this.updateProjectedLayout());
        this.update();
    }

    public setCurrencySign(sign: string): void {
        this.currencySign = sign;
        this.update();
    }

    public update(): void {
        const view = this.session.getOnlineTableView();
        if (view === null) {
            this.setBadgesVisible(false);
            return;
        }
        const maxSeats = view.maxSeats ?? DEFAULT_MAX_SEATS;
        const seatSignature = view.seats
            .map((seat) => `${seat.seatIndex}:${seat.seatId}:${seat.isLocal ? 1 : 0}`)
            .join(",");
        const signature = `${maxSeats}|${view.localSeatIndex ?? "none"}|${seatSignature}`;
        if (signature !== this.badgeSignature) {
            this.badgeSignature = signature;
            this.rebuildBadges(view.seats, view.localSeatIndex, maxSeats);
        }
        if (view.phase === "Betting") {
            this.seatsActedThisRound.clear();
        }
        for (const seat of view.seats) {
            if (seat.isActing) {
                this.seatsActedThisRound.add(seat.seatIndex);
            }
            const badge = this.badges.find((candidate) => candidate.seatIndex === seat.seatIndex);
            if (badge !== undefined) {
                const hasActed = !seat.isActing && this.seatsActedThisRound.has(seat.seatIndex);
                this.updateBadgeContent(badge, seat, view.phase, hasActed);
            }
        }
    }

    private rebuildBadges(seats: readonly OnlineSeatBadge[], localSeatIndex: number | null, maxSeats: number): void {
        for (const badge of this.badges) {
            badge.panel.dispose();
            badge.activeMarker.dispose();
        }
        this.badges.length = 0;

        for (const seat of seats) {
            const isLocal = localSeatIndex !== null && seat.seatIndex === localSeatIndex;
            const visualSlot = mapServerSeatToVisualSlot(seat.seatIndex, localSeatIndex, maxSeats);
            const anchor = computeSeatAnchor(visualSlot, isLocal, maxSeats);

            const activeMarker = new Rectangle(`seatHudActiveMarker_${seat.seatIndex}`);
            activeMarker.background = "transparent";
            activeMarker.color = Theme.color.accent;
            activeMarker.thickness = 3;
            activeMarker.cornerRadius = 24;
            activeMarker.shadowColor = Theme.color.glowAccent;
            activeMarker.shadowBlur = 18;
            activeMarker.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            activeMarker.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            activeMarker.isVisible = false;
            activeMarker.isHitTestVisible = false;
            this.guiTexture.addControl(activeMarker);

            const panel = new Rectangle(`seatHudBadge_${seat.seatIndex}`);
            panel.width = `${SEAT_BADGE_WIDTH}px`;
            panel.height = `${SEAT_BADGE_HEIGHT}px`;
            panel.cornerRadius = 14;
            panel.background = Theme.color.surface;
            panel.color = Theme.color.border;
            panel.thickness = 2;
            panel.shadowColor = Theme.color.shadow;
            panel.shadowBlur = 10;
            panel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
            panel.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
            panel.isHitTestVisible = false;

            const stack = new StackPanel(`seatHudBadgeStack_${seat.seatIndex}`);
            stack.width = "100%";
            stack.height = "100%";
            stack.paddingTop = "4px";
            stack.paddingBottom = "4px";
            panel.addControl(stack);

            const seatLabelText = new TextBlock(`seatHudSeatLabel_${seat.seatIndex}`, seat.label);
            seatLabelText.height = "18px";
            seatLabelText.fontFamily = Theme.displayFontFamily;
            seatLabelText.fontSize = 15;
            seatLabelText.color = Theme.color.text;
            seatLabelText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            stack.addControl(seatLabelText);

            const statsText = new TextBlock(`seatHudStats_${seat.seatIndex}`, "");
            statsText.height = "16px";
            statsText.fontFamily = Theme.fontFamily;
            statsText.fontSize = 12;
            statsText.color = Theme.color.textMuted;
            statsText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            stack.addControl(statsText);

            const statusPill = new Rectangle(`seatHudStatusPill_${seat.seatIndex}`);
            statusPill.width = STATUS_PILL_WIDTH;
            statusPill.height = "16px";
            statusPill.cornerRadius = 8;
            statusPill.background = Theme.color.surfaceRaised;
            statusPill.color = Theme.color.border;
            statusPill.thickness = 1;
            statusPill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            stack.addControl(statusPill);

            const statusText = new TextBlock(`seatHudStatusText_${seat.seatIndex}`, "");
            statusText.fontFamily = Theme.displayFontFamily;
            statusText.fontSize = 10;
            statusText.color = Theme.color.text;
            statusText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
            statusText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
            statusPill.addControl(statusText);

            if (isLocal) {
                const youBadge = new Rectangle(`seatHudYouBadge_${seat.seatIndex}`);
                youBadge.width = "34px";
                youBadge.height = "16px";
                youBadge.cornerRadius = 8;
                youBadge.background = Theme.color.accent;
                youBadge.color = "transparent";
                youBadge.thickness = 0;
                youBadge.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
                youBadge.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
                youBadge.left = "-6px";
                youBadge.top = "4px";
                const youText = new TextBlock(`seatHudYouText_${seat.seatIndex}`, "You");
                youText.fontFamily = Theme.displayFontFamily;
                youText.fontSize = 11;
                youText.color = Theme.color.onAccent;
                youText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
                youText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
                youBadge.addControl(youText);
                panel.addControl(youBadge);
            }

            disableHitTesting(panel);
            this.guiTexture.addControl(panel);
            this.badges.push({
                seatIndex: seat.seatIndex,
                isLocal,
                anchor,
                panel,
                activeMarker,
                seatLabelText,
                statsText,
                statusPill,
                statusText,
                cardHalfHeight: (Constants.CARD_HEIGHT * anchor.scale) / 2,
            });
        }
    }

    private updateBadgeContent(
        badge: SeatBadgeView,
        seat: OnlineSeatBadge,
        phase: OnlineHudState["phase"],
        hasActed: boolean,
    ): void {
        const isActing = seat.isActing;
        badge.panel.background = isActing ? Theme.color.surfaceHover : Theme.color.surface;
        badge.panel.color = isActing ? Theme.color.accent : Theme.color.border;
        badge.panel.thickness = isActing ? 3 : 2;
        badge.panel.shadowColor = isActing ? Theme.color.glowAccent : Theme.color.shadow;
        badge.panel.shadowBlur = isActing ? 18 : 10;
        badge.panel.isVisible = true;
        badge.activeMarker.isVisible = isActing;

        badge.seatLabelText.text = seat.label.length > 0 ? seat.label : `Seat ${seat.seatIndex + 1}`;
        badge.seatLabelText.color = isActing ? Theme.color.accent : Theme.color.text;
        badge.statsText.text = formatSeatStats(seat, this.currencySign);

        const status = seatStatusLabel(seat, phase, hasActed);
        badge.statusText.text = status;
        styleStatusPill(badge.statusPill, badge.statusText, status);
    }

    private setBadgesVisible(visible: boolean): void {
        for (const badge of this.badges) {
            badge.panel.isVisible = visible;
            if (!visible) {
                badge.activeMarker.isVisible = false;
            }
        }
    }

    private updateProjectedLayout(): void {
        if (this.disposed) {
            return;
        }
        const camera = this.scene.activeCamera;
        if (camera === null) {
            return;
        }
        const engine = this.scene.getEngine();
        const renderWidth = engine.getRenderWidth();
        const renderHeight = engine.getRenderHeight();
        if (renderWidth <= 0 || renderHeight <= 0) {
            return;
        }
        const virtualWidth = this.guiTexture.idealWidth;
        const virtualScale = virtualWidth / renderWidth;
        const virtualHeight = renderHeight * virtualScale;
        const transform = this.scene.getTransformMatrix();
        const viewport = camera.viewport.toGlobal(renderWidth, renderHeight);
        const project = (x: number, y: number, z: number): { x: number; y: number } => {
            const projected = Vector3.Project(new Vector3(x, y, z), Matrix.Identity(), transform, viewport);
            return { x: projected.x * virtualScale, y: projected.y * virtualScale };
        };
        const center = project(0, Constants.CARD_Y_POS, TABLE_ARC_CENTRE_Z);
        const halfWidth = SEAT_BADGE_WIDTH / 2;
        const halfHeight = SEAT_BADGE_HEIGHT / 2;

        for (const badge of this.badges) {
            const { anchor } = badge;
            const projectedAnchor = project(anchor.x, Constants.CARD_Y_POS, anchor.z);
            const radialOffset = rotateXZ(0, badge.cardHalfHeight, anchor.yawRadians);
            const projectedOuter = project(anchor.x + radialOffset.x, Constants.CARD_Y_POS, anchor.z + radialOffset.z);
            let dirX = projectedAnchor.x - center.x;
            let dirY = projectedAnchor.y - center.y;
            const dirLength = Math.hypot(dirX, dirY);
            if (dirLength > 1e-6) {
                dirX /= dirLength;
                dirY /= dirLength;
            } else {
                dirX = 0;
                dirY = 1;
            }
            const outwardDistance = Math.hypot(
                projectedOuter.x - projectedAnchor.x,
                projectedOuter.y - projectedAnchor.y,
            );
            const panelExtent = Math.abs(dirX) * halfWidth + Math.abs(dirY) * halfHeight;
            const distance = outwardDistance + SEAT_BADGE_GAP + panelExtent;
            const centerX = clamp(
                projectedAnchor.x + dirX * distance,
                halfWidth + SCREEN_MARGIN,
                virtualWidth - halfWidth - SCREEN_MARGIN,
            );
            const centerY = clamp(
                projectedAnchor.y + dirY * distance,
                halfHeight + SCREEN_MARGIN,
                virtualHeight - halfHeight - SCREEN_MARGIN,
            );
            badge.panel.left = `${centerX - halfWidth}px`;
            badge.panel.top = `${centerY - halfHeight}px`;

            if (badge.activeMarker.isVisible) {
                const halfFan = (badge.isLocal ? LOCAL_MAX_FAN_WIDTH : NEIGHBOR_MAX_FAN_WIDTH) / 2;
                const corners: readonly (readonly [number, number])[] = [
                    [-halfFan, -badge.cardHalfHeight],
                    [halfFan, -badge.cardHalfHeight],
                    [halfFan, badge.cardHalfHeight],
                    [-halfFan, badge.cardHalfHeight],
                ];
                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;
                for (const [localX, localZ] of corners) {
                    const offset = rotateXZ(localX, localZ, anchor.yawRadians);
                    const projected = project(anchor.x + offset.x, Constants.CARD_Y_POS, anchor.z + offset.z);
                    minX = Math.min(minX, projected.x);
                    maxX = Math.max(maxX, projected.x);
                    minY = Math.min(minY, projected.y);
                    maxY = Math.max(maxY, projected.y);
                }
                badge.activeMarker.left = `${minX - ACTIVE_MARKER_PADDING}px`;
                badge.activeMarker.top = `${minY - ACTIVE_MARKER_PADDING}px`;
                badge.activeMarker.width = `${maxX - minX + ACTIVE_MARKER_PADDING * 2}px`;
                badge.activeMarker.height = `${maxY - minY + ACTIVE_MARKER_PADDING * 2}px`;
            }
        }
    }

    public override dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        if (this.layoutObserver !== null) {
            this.scene.onBeforeRenderObservable.remove(this.layoutObserver);
        }
        this.badges.length = 0;
        super.dispose();
    }
}
