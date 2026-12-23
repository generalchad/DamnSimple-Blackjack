import { MapSession } from "../casino/editor/MapSession";
import { CasinoMap, MapProblem } from "../casino/floor/CasinoMap";
import { checkCasinoMap } from "../casino/floor/MapChecker";
import { button, html } from "./EditorElements";

/** The check takes about a tenth of a second, so it waits until the changes stop for a moment. */
const PAUSE_MS = 250;

/** What is wrong with the map as it is now, with a button for each to go there. */
export class ProblemList {
    public readonly element: HTMLElement;
    private readonly summary = html("p", { role: "status" });
    private readonly list = html("ul");
    private checked: CasinoMap | null = null;
    private timer = 0;

    /**
     * @param onGo Called with a problem to look at.
     * @param onFound Called with every problem after each check.
     */
    constructor(
        private readonly session: MapSession,
        private readonly onGo: (problem: MapProblem) => void,
        private readonly onFound: (problems: readonly MapProblem[]) => void,
    ) {
        this.element = html("section", { class: "problems", "aria-label": "Problems" }, this.summary, this.list);
        session.onChange(() => this.checkSoon());
        this.checkSoon();
    }

    private checkSoon(): void {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => {
            const { map, isDragging } = this.session;
            if (!isDragging && map !== this.checked) {
                this.checked = map;
                this.show(checkCasinoMap(map));
            }
        }, PAUSE_MS);
    }

    private show(problems: readonly MapProblem[]): void {
        this.summary.textContent = describe(problems);
        this.list.replaceChildren(
            ...problems.map((problem) =>
                html(
                    "li",
                    {},
                    button(sentence(problem), () => this.onGo(problem), {
                        class: problem.mustFix ? "must-fix" : "worth-a-look",
                    }),
                ),
            ),
        );
        this.onFound(problems);
    }
}

function describe(problems: readonly MapProblem[]): string {
    if (problems.length === 0) {
        return "Nothing is wrong with the map.";
    }
    const mustFix = problems.filter((problem) => problem.mustFix).length;
    const others = problems.length - mustFix;
    return [mustFix > 0 ? `${mustFix} to fix` : "", others > 0 ? `${others} worth a look` : ""]
        .filter((part) => part !== "")
        .join(", ");
}

export function sentence({ part, problem }: MapProblem): string {
    return `${part.charAt(0).toUpperCase()}${part.slice(1)} ${problem}.`;
}
