import type { ReactElement } from 'react';
import { FieldError, Input, Label, TextField as AriaTextField } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './TextField.module.scss';

interface TextFieldProps {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly type: 'email' | 'password' | 'text';
    readonly autoComplete: string;
    readonly isRequired?: boolean;
}

/**
 * A labelled text input. Validation is the browser's own (required, type): an invalid field is
 * marked aria-invalid and its message is shown below it.
 */
export default function TextField({
    label,
    value,
    onChange,
    type,
    autoComplete,
    isRequired = false,
}: TextFieldProps): ReactElement {
    return (
        <AriaTextField
            className={cssClass(styles, 'root')}
            value={value}
            onChange={onChange}
            type={type}
            autoComplete={autoComplete}
            isRequired={isRequired}
            validationBehavior="native"
        >
            <Label className={cssClass(styles, 'label')}>{label}</Label>
            <Input className={cssClass(styles, 'input')} />
            <FieldError className={cssClass(styles, 'error')} />
        </AriaTextField>
    );
}
