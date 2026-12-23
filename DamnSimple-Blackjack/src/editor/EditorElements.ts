const SVG = "http://www.w3.org/2000/svg";

type Attributes = Readonly<Record<string, string | number>>;

function fill<T extends Element>(element: T, attributes: Attributes, children: readonly (Node | string)[]): T {
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
    element.append(...children);
    return element;
}

export function html<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attributes: Attributes = {},
    ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
    return fill(document.createElement(tag), attributes, children);
}

export function svg<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Attributes = {},
    ...children: (Node | string)[]
): SVGElementTagNameMap[K] {
    return fill(document.createElementNS(SVG, tag), attributes, children);
}

export function button(label: string, onClick: () => void, attributes: Attributes = {}): HTMLButtonElement {
    const element = html("button", { type: "button", ...attributes }, label);
    element.addEventListener("click", onClick);
    return element;
}

/** Asks a question over the whole page. Escape gives null. The first choice is the one to press Enter on. */
export function choose<T extends string>(
    title: string,
    question: string,
    choices: readonly { readonly value: T; readonly label: string }[],
): Promise<T | null> {
    return new Promise((done) => {
        const dialog = html("dialog", { class: "casino-editor-dialog", "aria-label": title });
        const buttons = choices.map(({ value, label }, index) =>
            button(label, () => dialog.close(value), index === 0 ? { class: "primary" } : {}),
        );
        dialog.append(html("h2", {}, title), question, html("div", { class: "choices" }, ...buttons));
        // The editor's own keys wait until this is answered.
        dialog.addEventListener("keydown", (event) => event.stopPropagation());
        dialog.addEventListener("close", () => {
            dialog.remove();
            done(choices.find(({ value }) => value === dialog.returnValue)?.value ?? null);
        });
        document.body.append(dialog);
        dialog.showModal();
        buttons[0].focus();
    });
}
