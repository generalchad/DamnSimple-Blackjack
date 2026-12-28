import { isRecord } from "../utils/isRecord";

export type RuleValue = string | number | boolean;

export interface RuleChoice<Value extends RuleValue> {
    readonly value: Value;
    /** What players read. */
    readonly name: string;
}

/** One rule that differs between places. Only choices that real casinos or players use belong here. */
export interface RuleOption<Value extends RuleValue> {
    readonly name: string;
    /** What it changes, in one line of plain words. */
    readonly description: string;
    readonly standard: Value;
    readonly choices: readonly RuleChoice<Value>[];
}

/** A set of choices with a name, such as the rules of one region. What it leaves out is standard. */
export interface RuleVersion<Rules> {
    readonly id: string;
    readonly name: string;
    readonly rules: Partial<Rules>;
}

/** Holds a game's rules to plain values, so that they can be saved and sent. */
export type RuleSet<Rules> = { readonly [Id in keyof Rules]: RuleValue };

/** Every rule of a game that its players can change. The compiler asks for an option for each. */
export interface RuleList<Rules extends RuleSet<Rules>> {
    readonly options: { readonly [Id in keyof Rules]: RuleOption<Rules[Id]> };
    readonly versions: readonly RuleVersion<Rules>[];
}

/** Reads saved or sent rules. A choice that is missing or unknown becomes the standard one. */
export function readRules<Rules extends RuleSet<Rules>>({ options }: RuleList<Rules>, saved: unknown): Rules {
    const chosen = isRecord(saved) ? saved : {};
    return Object.fromEntries(
        Object.entries<RuleOption<RuleValue>>(options).map(([id, { choices, standard }]) => [
            id,
            choices.find(({ value }) => value === chosen[id])?.value ?? standard,
        ]),
    ) as unknown as Rules;
}

export function standardRules<Rules extends RuleSet<Rules>>(list: RuleList<Rules>): Rules {
    return readRules(list, null);
}

export function versionRules<Rules extends RuleSet<Rules>>(list: RuleList<Rules>, version: RuleVersion<Rules>): Rules {
    return readRules(list, version.rules);
}

/** The named version that has exactly these rules, or null when they are a mix of the player's own. */
export function versionWith<Rules extends RuleSet<Rules>>(
    list: RuleList<Rules>,
    rules: Rules,
): RuleVersion<Rules> | null {
    return list.versions.find((version) => areSameRules(list, versionRules(list, version), rules)) ?? null;
}

export function areSameRules<Rules extends RuleSet<Rules>>(list: RuleList<Rules>, one: Rules, other: Rules): boolean {
    return (Object.keys(list.options) as (keyof Rules)[]).every((id) => one[id] === other[id]);
}
