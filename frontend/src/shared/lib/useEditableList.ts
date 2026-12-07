import { useState } from 'react';

/** A row of an editable list: its value and a stable key for React (not sent to the server). */
export interface Row<T> {
    readonly key: string;
    readonly value: T;
}

let lastKey = 0;

function row<T>(value: T): Row<T> {
    lastKey += 1;
    return { key: `row-${String(lastKey)}`, value };
}

export interface EditableList<T> {
    readonly rows: readonly Row<T>[];
    readonly values: () => T[];
    readonly add: (value: T) => void;
    readonly replace: (index: number, value: T) => void;
    readonly remove: (index: number) => void;
    /** Swaps a row with its neighbour (`-1` up, `1` down); a move past either end does nothing. */
    readonly move: (index: number, step: -1 | 1) => void;
}

/** Local state of a list the user adds to, edits, reorders and removes from. */
export function useEditableList<T>(initial: readonly T[]): EditableList<T> {
    const [rows, setRows] = useState<readonly Row<T>[]>(() => initial.map(row));
    return {
        rows,
        values: () => rows.map(({ value }) => value),
        add: (value) => {
            setRows([...rows, row(value)]);
        },
        replace: (index, value) => {
            setRows(rows.map((old, at) => (at === index ? { key: old.key, value } : old)));
        },
        remove: (index) => {
            setRows(rows.filter((_, at) => at !== index));
        },
        move: (index, step) => {
            const target = index + step;
            const from = rows[index];
            const to = rows[target];
            if (from === undefined || to === undefined) {
                return;
            }
            const next = [...rows];
            next[index] = to;
            next[target] = from;
            setRows(next);
        },
    };
}
