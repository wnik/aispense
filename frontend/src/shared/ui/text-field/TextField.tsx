import type { ReactElement } from 'react';
import { Input, Label, TextField as AriaTextField } from 'react-aria-components';
import FieldMessages from '@/shared/ui/field-messages/FieldMessages';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './TextField.module.scss';

interface TextFieldProps {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly type?: 'email' | 'password' | 'text' | 'date';
    readonly autoComplete?: string;
    readonly isRequired?: boolean;
    /** The on-screen keyboard to offer, e.g. `decimal` for amounts. */
    readonly inputMode?: 'decimal' | 'text';
    /** A hint below the input, tied to it with aria-describedby. */
    readonly description?: string;
    /** The latest upper bound of a date input (`YYYY-MM-DD`). */
    readonly max?: string;
    readonly maxLength?: number;
    /**
     * The server's message for this field. A form that passes it (also as null) validates on the
     * server: the browser does not block submitting, and the message is shown and announced here.
     * Without it the browser's own validation (required, type) applies.
     */
    readonly errorMessage?: string | null;
}

/** A labelled input whose description and error are tied to it; an invalid one is aria-invalid. */
export default function TextField({
    label,
    value,
    onChange,
    type = 'text',
    autoComplete = 'off',
    isRequired = false,
    inputMode,
    description,
    max,
    maxLength,
    errorMessage,
}: TextFieldProps): ReactElement {
    const serverValidated = errorMessage !== undefined;
    return (
        <AriaTextField
            className={cssClass(styles, 'root')}
            value={value}
            onChange={onChange}
            type={type}
            autoComplete={autoComplete}
            isRequired={isRequired}
            isInvalid={typeof errorMessage === 'string'}
            validationBehavior={serverValidated ? 'aria' : 'native'}
            {...(maxLength === undefined ? {} : { maxLength })}
        >
            <Label className={cssClass(styles, 'label')}>{label}</Label>
            <Input
                className={cssClass(styles, 'input')}
                {...(inputMode === undefined ? {} : { inputMode })}
                {...(max === undefined ? {} : { max })}
            />
            <FieldMessages description={description} errorMessage={errorMessage} />
        </AriaTextField>
    );
}
