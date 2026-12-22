import { withSvgPixelSize } from "./SvgDataUri";

const SVG_DATA_URI = "data:image/svg+xml";
const RENDER_TIMEOUT_MS = 5000;

/** Supplies the picture of a card face, drawn at the asked size. */
export interface CardImageSource {
    load(cid: string, width: number, height: number): Promise<CanvasImageSource>;
    dispose(): void;
}

/**
 * Draws card faces with CardMeister's `<playing-card>` element. The element only renders while
 * it is in the page, so this owns a hidden, off-screen container for it.
 */
export class CardImageLoader implements CardImageSource {
    private readonly container: HTMLElement;

    constructor() {
        this.container = document.createElement("div");
        this.container.id = "cardmeister-internal-temp-container";
        Object.assign(this.container.style, {
            position: "absolute",
            left: "-9999px",
            top: "-9999px",
            width: "300px",
            height: "400px",
            overflow: "hidden",
            pointerEvents: "none",
        });
        document.body.appendChild(this.container);
    }

    public async load(cid: string, width: number, height: number): Promise<CanvasImageSource> {
        const source = await this.renderCardSvg(cid, width, height);
        return decodeImage(withSvgPixelSize(source, width, height), cid);
    }

    public dispose(): void {
        this.container.remove();
    }

    /** CardMeister builds its `<img>` some time after the element joins the page, so watch for it. */
    private renderCardSvg(cid: string, width: number, height: number): Promise<string> {
        return new Promise((resolve, reject) => {
            const element = document.createElement("playing-card");
            element.setAttribute("cid", cid);
            element.style.display = "inline-block";
            element.style.width = `${width}px`;
            element.style.height = `${height}px`;

            const stop = (): void => {
                observer.disconnect();
                window.clearTimeout(timeout);
                element.remove();
            };
            const observer = new MutationObserver(() => {
                const source = element.querySelector("img")?.src;
                if (source?.startsWith(SVG_DATA_URI)) {
                    stop();
                    resolve(source);
                }
            });
            const timeout = window.setTimeout(() => {
                stop();
                reject(new Error(`CardMeister did not draw card ${cid} in ${RENDER_TIMEOUT_MS} ms.`));
            }, RENDER_TIMEOUT_MS);

            observer.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
            this.container.appendChild(element);
        });
    }
}

function decodeImage(source: string, cid: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`The browser could not decode the SVG for card ${cid}.`));
        image.src = source;
    });
}
