// src/scenes/components/tableenvironment.ts
// Restore setupCamera/setupLighting and fix Constants import path
import {
    Scene,
    Vector3,
    HemisphericLight,
    MeshBuilder,
    StandardMaterial,
    Color3,
    Color4,
    UniversalCamera,
    Mesh,
    PointLight,
} from "@babylonjs/core";
import { DeckVisual } from "./DeckVisual";
import { Constants } from "../../Constants"; // *** CORRECTED Import Path ***
import { Logger } from "../../utils/Logger";

export class TableEnvironment {
    private scene: Scene;
    private table!: Mesh;
    private deckVisual: DeckVisual;

    /**
     * Constructs a new TableEnvironment.
     * Initializes the scene, sets up the camera and lighting, and creates the table and the deck.
     *
     * @param scene - The Babylon.js scene where the table environment will be rendered.
     * @param getCardsRemaining - How many cards the shoe holds now; the deck is drawn that tall.
     */
    constructor(scene: Scene, getCardsRemaining: () => number) {
        this.scene = scene;
        Logger.debug("[TableEnv] Constructor called.");
        this.scene.clearColor = new Color4(0.05, 0.2, 0.05, 1);

        this.setupCamera();
        this.setupLighting();
        this.table = this.createTable();

        this.deckVisual = new DeckVisual(this.scene, this.getDeckPosition(), getCardsRemaining);
        Logger.debug("[TableEnv] Constructor finished.");
    }

    /**
     * Sets up the camera for the scene.
     * Positions the camera above the table and sets its target to the center of the table.
     */
    private setupCamera(): void {
        const camera = new UniversalCamera("camera", new Vector3(0, 15, 0), this.scene);
        camera.setTarget(new Vector3(0, 0, 0));
        camera.fov = 0.4;
        Logger.debug("[TableEnv] Camera setup.");
    }

    /**
     * Sets up the lighting for the scene.
     * Creates an ambient light and a fill light to illuminate the table and cards.
     * The ambient light is a hemispheric light pointing down from above the table.
     * The fill light is a point light positioned above the table and pointing down.
     * The fill light has a smaller range than the ambient light, so it provides a bit more focus.
     */
    private setupLighting(): void {
        const ambientLight = new HemisphericLight("ambientLight", new Vector3(0, 1, 0), this.scene);
        ambientLight.intensity = 1.0;
        ambientLight.diffuse = new Color3(1, 1, 1);
        ambientLight.specular = new Color3(0.1, 0.1, 0.1);
        ambientLight.groundColor = new Color3(0.5, 0.5, 0.5);

        const fillLight = new PointLight("fillLight", new Vector3(0, 8, 0), this.scene);
        fillLight.intensity = 0.25;
        fillLight.diffuse = new Color3(0.9, 0.9, 1.0);
        fillLight.specular = new Color3(0.05, 0.05, 0.05);
        fillLight.range = 30;
        Logger.debug("[TableEnv] Lighting setup.");
    }

    /**
     * Creates a mesh for the table.
     * The mesh is a box with width, height, and depth of 10, 0.5, and 8 respectively.
     * The mesh is given a material with a diffuse color that matches the table color.
     * The table is positioned so that its top surface is at y=0.
     * @returns The mesh for the table.
     */
    private createTable(): Mesh {
        const table = MeshBuilder.CreateBox("table", { width: 10, height: 0.5, depth: 8 }, this.scene);
        const tableMaterial = new StandardMaterial("tableMaterial", this.scene);
        tableMaterial.diffuseColor = new Color3(0.15, 0.35, 0.15);
        table.material = tableMaterial;
        table.position.y = -0.25; // Center of table is at -0.25, so top surface is at Y=0

        Logger.debug("[TableEnv] Table created.");
        return table;
    }

    /**
     * Retrieves the current Babylon.js scene instance.
     *
     * @returns {Scene} The scene associated with the table environment.
     */
    public getScene(): Scene {
        return this.scene;
    }
    public getDeckPosition(): Vector3 {
        return new Vector3(Constants.DECK_POSITION_X, 0, Constants.DECK_POSITION_Z);
    }

    /**
     * Disposes all elements of the TableEnvironment instance.
     *
     * This disposes the table mesh and its material, and the deck.
     *
     * Called by GameScene when it needs to dispose its resources.
     */
    public dispose(): void {
        Logger.debug("[TableEnv] Disposing TableEnvironment elements");
        this.table?.dispose();
        this.deckVisual.dispose();
        this.scene.getMaterialByName("tableMaterial")?.dispose();
        Logger.debug("[TableEnv] Disposed.");
    }
}
