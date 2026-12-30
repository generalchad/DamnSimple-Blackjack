import { BuildWatch } from "./BuildWatch";

/** The id of this page's build, which webpack fills in. */
declare const __webpack_hash__: string;

const BUILD_ID_ADDRESS = "/build-id";
const CHECK_MS = 10_000;

/**
 * Writes a faint note in the lower left corner once the dev server has a newer build than this page. Pages reload by
 * themselves, but not after they lost touch with the server, as when the computer slept.
 */
export function markStaleBuild(): void {
    const watch = new BuildWatch({
        ownId: __webpack_hash__,
        readNewestId: async () => {
            const response = await fetch(BUILD_ID_ADDRESS, { cache: "no-store" });
            return response.ok ? (await response.text()).trim() : "";
        },
        onStale: showMark,
    });
    const check = (): void => void watch.check();
    window.setInterval(check, CHECK_MS);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
}

function showMark(): void {
    const mark = document.createElement("div");
    mark.id = "staleBuildMark";
    mark.setAttribute("role", "status");
    mark.textContent = "Stale build · reload the page";
    Object.assign(mark.style, {
        position: "fixed",
        left: "max(10px, env(safe-area-inset-left))",
        bottom: "max(8px, env(safe-area-inset-bottom))",
        zIndex: "900",
        color: "#FFD9A0",
        font: "12px/1.3 system-ui, sans-serif",
        opacity: "0.55",
        textShadow: "0 1px 2px #000",
        pointerEvents: "none",
    });
    document.body.append(mark);
}
