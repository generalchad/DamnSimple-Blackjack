import type { Container } from "@babylonjs/gui/2D/controls/container";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import type { OnlineConnectionStatus } from "../game/TableSession";
import { createSpacer, createThemedButton } from "./factories/ThemedControls";
import { positionStatusSign } from "./StatusStrip";
import { Theme } from "./Theme";

/** How long an online error message stays visible when there is no connection problem to show instead. */
const ERROR_DISPLAY_MS = 4000;

interface Problem {
    readonly text: string;
    /** Whether the player should be offered a table in the page instead. */
    readonly offersSolo?: boolean;
    /** Whether it is likely to pass by itself. */
    readonly isPassing?: boolean;
}

const PROBLEMS: Readonly<Record<OnlineConnectionStatus, Problem | null>> = {
    connected: null,
    disconnected: null,
    connecting: { text: "Connecting...", isPassing: true },
    reconnecting: { text: "Reconnecting...", isPassing: true },
    table_busy: { text: "Table Busy — try again or play Solo", offersSolo: true },
    version_mismatch: { text: "Update Required — reload app" },
    session_replaced: { text: "Session Moved to Another Tab", offersSolo: true },
    offline: { text: "Offline — Solo Play Available", offersSolo: true },
};

/** The sign over any online table that says what is wrong with the connection, or why the server refused something. */
export class ConnectionNotice {
    private readonly banner: Rectangle;
    private readonly message: TextBlock;
    private readonly spacer: Control;
    private readonly playSolo: Control;
    private lastError: string | null = null;
    private lastErrorAtMs = 0;
    private isErrorExpired = false;

    /** @param onPlaySolo Takes the player to a table in the page. Without it, the sign does not offer one. */
    constructor(
        layer: Container,
        private readonly onPlaySolo: (() => void) | undefined,
    ) {
        this.banner = new Rectangle("onlineConnectionBanner");
        positionStatusSign(this.banner);
        this.banner.adaptHeightToChildren = true;
        this.banner.cornerRadius = Theme.radius.control;
        this.banner.background = Theme.color.surface;
        this.banner.color = Theme.color.border;
        this.banner.thickness = 2;
        this.banner.shadowColor = Theme.color.shadow;
        this.banner.shadowBlur = 14;
        this.banner.shadowOffsetY = 4;
        this.banner.isVisible = false;
        layer.addControl(this.banner);

        const stack = new StackPanel("onlineConnectionStack");
        stack.width = "100%";
        stack.paddingTop = "6px";
        stack.paddingBottom = "6px";
        stack.paddingLeft = "12px";
        stack.paddingRight = "12px";
        this.banner.addControl(stack);

        this.message = new TextBlock("onlineConnectionMessage", "");
        this.message.height = "26px";
        this.message.fontFamily = Theme.displayFontFamily;
        this.message.fontSize = 16;
        this.message.color = Theme.color.text;
        this.message.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        stack.addControl(this.message);

        this.spacer = createSpacer("6px");
        this.spacer.isVisible = false;
        stack.addControl(this.spacer);

        const button = createThemedButton("playSoloButton", "Play Solo", "primary", "140px");
        button.height = "36px";
        button.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
        button.isVisible = false;
        button.onPointerUpObservable.add(() => this.onPlaySolo?.());
        stack.addControl(button);
        this.playSolo = button;
    }

    /** Shows a connection problem, or else a new error for a while. Returns what it says, or null when hidden. */
    public show(status: OnlineConnectionStatus, error: string | null): string | null {
        const problem = PROBLEMS[status];
        const freshError = this.freshErrorOf(error);
        const text = problem?.text ?? freshError;
        this.banner.isVisible = text !== null;
        if (text === null) {
            return null;
        }
        const isError = problem === null;
        const offersSolo = problem?.offersSolo === true && this.onPlaySolo !== undefined;
        this.message.text = text;
        this.message.color = problem?.isPassing === true ? Theme.color.textMuted : Theme.color.text;
        this.banner.color = isError ? Theme.color.danger : Theme.color.border;
        this.playSolo.isVisible = offersSolo;
        this.spacer.isVisible = offersSolo;
        return text;
    }

    private freshErrorOf(error: string | null): string | null {
        const nowMs = performance.now();
        if (error !== this.lastError) {
            this.lastError = error;
            this.lastErrorAtMs = nowMs;
            this.isErrorExpired = false;
        } else if (nowMs - this.lastErrorAtMs >= ERROR_DISPLAY_MS) {
            this.isErrorExpired = true;
        }
        return this.isErrorExpired ? null : error;
    }
}
