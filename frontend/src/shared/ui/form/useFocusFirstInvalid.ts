import { useEffect, useRef, type RefObject } from 'react';

/**
 * Moves focus to the first invalid field inside the returned ref's element whenever a new set
 * of field errors arrives, so a keyboard or screen reader user lands on what to fix (WCAG 3.3.1).
 */
export function useFocusFirstInvalid<T extends HTMLElement>(
    fieldErrors: Readonly<Record<string, string>>,
): RefObject<T | null> {
    const containerRef = useRef<T>(null);
    useEffect(() => {
        if (Object.keys(fieldErrors).length > 0) {
            // A select's button cannot carry aria-invalid; it is marked with data-invalid.
            containerRef.current
                ?.querySelector<HTMLElement>('[aria-invalid="true"], button[data-invalid]')
                ?.focus();
        }
    }, [fieldErrors]);
    return containerRef;
}
