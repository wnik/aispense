/**
 * The scoped name of a class from a CSS Module. Throws on a name the module does not define, so a
 * typo fails the first render instead of leaving an element unstyled.
 */
export function cssClass(classes: CSSModuleClasses, name: string): string {
    const scoped = classes[name];
    if (scoped === undefined) {
        throw new Error(`Unknown CSS module class: ${name}`);
    }
    return scoped;
}
