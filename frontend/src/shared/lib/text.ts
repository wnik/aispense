/** The text of an optional field for the API: an empty field means "no value" (null). */
export function blankToNull(text: string): string | null {
    return text.trim() === '' ? null : text;
}
