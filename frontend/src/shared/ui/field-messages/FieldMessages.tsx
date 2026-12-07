import type { ReactElement } from 'react';
import { FieldError, Text } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './FieldMessages.module.scss';

interface FieldMessagesProps {
    readonly description: string | undefined;
    readonly errorMessage: string | null | undefined;
}

/** The hint and the error of a React Aria field; both are tied to its input by the field. */
export default function FieldMessages({
    description,
    errorMessage,
}: FieldMessagesProps): ReactElement {
    return (
        <>
            {description === undefined ? null : (
                <Text slot="description" className={cssClass(styles, 'description')}>
                    {description}
                </Text>
            )}
            <FieldError className={cssClass(styles, 'error')}>
                {errorMessage ?? undefined}
            </FieldError>
        </>
    );
}
