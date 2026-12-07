import { useId, type ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './SelectField.module.scss';

export interface SelectOption {
    readonly value: string;
    readonly label: string;
}

interface SelectFieldProps {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly options: readonly SelectOption[];
    readonly isDisabled?: boolean;
    /** The server's message for this field; shown below and tied to the select. */
    readonly errorMessage?: string | null;
}

/**
 * A labelled native select: the platform's own keyboard and screen reader behaviour, also on
 * mobile. Used for short closed lists (kind, unit, VAT rate, payment method).
 */
export default function SelectField({
    label,
    value,
    onChange,
    options,
    isDisabled = false,
    errorMessage = null,
}: SelectFieldProps): ReactElement {
    const id = useId();
    const errorId = `${id}-error`;
    return (
        <div className={cssClass(styles, 'root')}>
            <label htmlFor={id} className={cssClass(styles, 'label')}>
                {label}
            </label>
            <select
                id={id}
                className={cssClass(styles, 'select')}
                value={value}
                disabled={isDisabled}
                aria-invalid={errorMessage === null ? undefined : true}
                aria-describedby={errorMessage === null ? undefined : errorId}
                onChange={(event) => {
                    onChange(event.target.value);
                }}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            {errorMessage === null ? null : (
                <span id={errorId} className={cssClass(styles, 'error')}>
                    {errorMessage}
                </span>
            )}
        </div>
    );
}
