import { Scene, StandardMaterial, Color3, Texture, DynamicTexture, Material } from "@babylonjs/core";
import { Card } from "../../game/Card";
import { Constants, QualityLevel, QualitySettings, DEFAULT_QUALITY_LEVEL } from "../../Constants";
import { Logger } from "../../utils/Logger";
import { withSvgPixelSize } from "./SvgDataUri";

/**
 * Loads and caches card face textures from CardMeister SVG elements.
 * Also owns the hidden off-screen container those elements are rendered in.
 */
export class CardTextureCache {
    private scene: Scene;
    private currentTextureSize: number;
    private cardFaceMaterials: Map<string, StandardMaterial> = new Map();
    private svgTextureCache: Map<string, Texture> = new Map();
    private internalTempCardContainer: HTMLElement;

    constructor(scene: Scene) {
        this.scene = scene;
        this.currentTextureSize = QualitySettings[DEFAULT_QUALITY_LEVEL].textureSize;
        this.internalTempCardContainer = this.createDefaultTempCardContainer();
        document.body.appendChild(this.internalTempCardContainer);
    }

    /**
     * Updates the texture size and clears the caches when the quality changes.
     * @param level The new quality level.
     */
    public setQualityLevel(level: QualityLevel): void {
        const newTextureSize = QualitySettings[level].textureSize;
        if (this.currentTextureSize !== newTextureSize) {
            Logger.debug(
                `%c[CardViz] Quality Change: Updating texture size from ${this.currentTextureSize} to ${newTextureSize}.`,
                "color: fuchsia",
            );
            this.currentTextureSize = newTextureSize;
            // Clear caches to force regeneration of textures and materials at the new resolution
            this.clearCaches();
            // Materials for dimmed/busted are simple colors, no need to clear unless they depend on texture size.
            Logger.debug(`%c[CardViz]   -> Cleared SVG texture and material caches.`, "color: fuchsia");
        }
    }

    /** Clears cached SVG textures and face materials without disposing them. */
    public clearCaches(): void {
        this.svgTextureCache.clear();
        this.cardFaceMaterials.clear();
    }

    /** Disposes every cached face material and texture, then empties the caches. */
    public disposeCaches(): void {
        for (const material of this.cardFaceMaterials.values()) {
            material.dispose();
        }
        for (const texture of this.svgTextureCache.values()) {
            texture.dispose();
        }
        this.clearCaches();
    }

    /** Disposes cached resources and removes the hidden off-screen container. */
    public dispose(): void {
        this.disposeCaches();
        this.internalTempCardContainer.remove();
    }

    /** The cached face materials, for toggling shared render properties. */
    public getFaceMaterials(): Iterable<StandardMaterial> {
        return this.cardFaceMaterials.values();
    }

    private createDefaultTempCardContainer(): HTMLElement {
        const container = document.createElement("div");
        container.id = "cardmeister-internal-temp-container";
        Object.assign(container.style, {
            position: "absolute",
            left: "-9999px",
            top: "-9999px",
            width: "300px",
            height: "400px",
            overflow: "hidden",
            pointerEvents: "none",
        });
        return container;
    }

    /**
     * Gets or creates the StandardMaterial for a card's face using an SVG texture.
     * Handles asynchronous texture loading.
     */
    public async getCardFaceMaterial(card: Card): Promise<StandardMaterial> {
        const cid = card.getCid();
        const materialCacheKey = `svgMat_${cid}_${this.currentTextureSize}`;

        if (this.cardFaceMaterials.has(materialCacheKey)) {
            return this.cardFaceMaterials.get(materialCacheKey)!;
        }

        const material = new StandardMaterial(materialCacheKey, this.scene);
        material.backFaceCulling = false;
        material.specularColor = new Color3(0.1, 0.1, 0.1);
        material.disableDepthWrite = true;
        // Set a temporary color while loading
        material.diffuseColor = new Color3(0.9, 0.9, 0.9);

        this.cardFaceMaterials.set(materialCacheKey, material);

        try {
            const svgTexture = await this.getOrCreateSVGTexture(card);
            material.diffuseTexture = svgTexture;

            material.useAlphaFromDiffuseTexture = true;
            material.transparencyMode = Material.MATERIAL_ALPHABLEND;

            material.diffuseColor = Color3.White();
        } catch (error) {
            Logger.error(
                `%c[CardViz] Failed to load SVG texture for ${cid} in getCardFaceMaterial:`,
                "color: red",
                error,
            );
            material.diffuseColor = new Color3(0, 1, 0);
            material.emissiveColor = new Color3(0, 0.5, 0);
            Logger.warn(
                `%c[CardViz]   -> Set material ${materialCacheKey} to GREEN error state for ${cid}`,
                "color: green; font-weight: bold;",
            );
        }

        return material;
    }

    /**
     * Gets a cached SVG texture or creates a new one by generating a <playing-card> element,
     * loading it into an HTMLImageElement, and then drawing it onto a DynamicTexture.
     * This method is more robust for handling SVG data URIs.
     */
    private getOrCreateSVGTexture(card: Card): Promise<Texture> {
        const cid = card.getCid();
        const textureCacheKey = `svgTex_dynamic_${cid}_${this.currentTextureSize}`;

        if (this.svgTextureCache.has(textureCacheKey)) {
            return Promise.resolve(this.svgTextureCache.get(textureCacheKey)!);
        }

        return new Promise((resolve, reject) => {
            const cardElement = document.createElement("playing-card");
            cardElement.setAttribute("cid", cid);
            cardElement.id = `temp-card-${cid}-${Date.now()}`;
            cardElement.style.display = "inline-block";
            cardElement.style.width = `${this.currentTextureSize}px`;
            cardElement.style.height = `${this.currentTextureSize * Constants.CARD_ASPECT_RATIO}px`;

            let observer: MutationObserver | null = null;
            let timeoutId: number | null = null;

            const cleanup = () => {
                if (observer) {
                    observer.disconnect();
                    observer = null;
                }
                if (timeoutId !== null) {
                    clearTimeout(timeoutId);
                    timeoutId = null;
                }
                if (cardElement.parentNode === this.internalTempCardContainer) {
                    this.internalTempCardContainer.removeChild(cardElement);
                }
            };

            const processImageSource = (imgSrc: string) => {
                const texWidth = this.currentTextureSize;
                const texHeight = this.currentTextureSize * Constants.CARD_ASPECT_RATIO;
                const image = new Image();
                image.onload = () => {
                    const texture = new DynamicTexture(
                        `dynamic_svg_${cid}_${this.currentTextureSize}`,
                        { width: texWidth, height: texHeight },
                        this.scene,
                        true,
                    );

                    texture.hasAlpha = true;

                    const ctx = texture.getContext();
                    ctx.drawImage(image, 0, 0, texWidth, texHeight);

                    texture.update(true);

                    this.svgTextureCache.set(textureCacheKey, texture);
                    cleanup();
                    resolve(texture);
                };
                image.onerror = (err) => {
                    Logger.error(`%c[CardViz]   -> HTMLImageElement FAILED to load SVG for ${cid}`, "color: red", err);
                    cleanup();
                    reject(new Error(`HTMLImageElement failed to load SVG data URI for ${cid}.`));
                };

                image.src = withSvgPixelSize(imgSrc, texWidth, texHeight);
            };

            // CardMeister builds its <img> asynchronously inside the custom element, so watch for it.
            observer = new MutationObserver((mutationsList) => {
                for (const mutation of mutationsList) {
                    let imgElement: HTMLImageElement | null = null;
                    if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
                        imgElement = cardElement.querySelector("img");
                    } else if (
                        mutation.type === "attributes" &&
                        mutation.attributeName === "src" &&
                        mutation.target instanceof HTMLImageElement
                    ) {
                        imgElement = mutation.target as HTMLImageElement;
                    }

                    if (imgElement && imgElement.src && imgElement.src.startsWith("data:image/svg+xml")) {
                        if (observer) {
                            observer.disconnect();
                            observer = null;
                        }
                        processImageSource(imgElement.src);
                        return;
                    }
                }
            });

            observer.observe(cardElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ["src"],
            });
            this.internalTempCardContainer.appendChild(cardElement);

            timeoutId = window.setTimeout(() => {
                timeoutId = null;
                if (!this.svgTextureCache.has(textureCacheKey)) {
                    const imgElement = cardElement.querySelector("img");
                    if (imgElement && imgElement.src && imgElement.src.startsWith("data:image/svg+xml")) {
                        if (observer) {
                            observer.disconnect();
                            observer = null;
                        }
                        processImageSource(imgElement.src);
                    } else {
                        Logger.error(
                            `%c[CardViz]   -> TIMEOUT waiting for internal <img> with data URI for ${cid}`,
                            "color: red; font-weight: bold;",
                        );
                        cleanup();
                        reject(new Error(`Timeout waiting for CardMeister element ${cid} to render SVG data URI.`));
                    }
                }
            }, 5000);
        });
    }
}
