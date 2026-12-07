import type { ReactElement } from 'react';
import Button from '@/shared/ui/button/Button';

interface FormActionsProps {
    readonly saveLabel: string;
    readonly isSaving: boolean;
    readonly onSave?: (() => void) | undefined;
    readonly onCancel?: (() => void) | undefined;
}

/**
 * The save button of a form (disabled and saying "Saving…" while a save is running) and an
 * optional Cancel. Without `onSave` the save button submits the surrounding form.
 */
export default function FormActions({
    saveLabel,
    isSaving,
    onSave,
    onCancel,
}: FormActionsProps): ReactElement {
    return (
        <>
            <Button
                type={onSave === undefined ? 'submit' : 'button'}
                isDisabled={isSaving}
                {...(onSave === undefined ? {} : { onPress: onSave })}
            >
                {isSaving ? 'Saving…' : saveLabel}
            </Button>
            {onCancel === undefined ? null : (
                <Button variant="secondary" onPress={onCancel}>
                    Cancel
                </Button>
            )}
        </>
    );
}
