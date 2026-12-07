import { useState } from 'react';

export interface Draft<T> {
    readonly draft: T;
    /** A change handler for one field, e.g. `onChange={setField('amount')}`. */
    readonly setField: <K extends keyof T>(key: K) => (value: T[K]) => void;
}

/** Local form state edited field by field, initialised once from `initial`. */
export function useDraft<T extends object>(initial: () => T): Draft<T> {
    const [draft, setDraft] = useState(initial);
    return {
        draft,
        setField: (key) => (value) => {
            setDraft((current) => ({ ...current, [key]: value }));
        },
    };
}
