import { useId, type ReactElement, type ReactNode, type SubmitEvent } from 'react';
import type { SectionView } from '@/features/documents/redux/selectors';
import FormActions from '@/shared/ui/form/FormActions';
import { useFocusFirstInvalid } from '@/shared/ui/form/useFocusFirstInvalid';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';
import SectionFeedback from './SectionFeedback';

interface SectionFormProps {
    readonly title: string;
    readonly view: SectionView;
    /** The submit button, e.g. "Save details". */
    readonly saveLabel: string;
    /** Announced once saved, e.g. "Details saved." */
    readonly savedText: string;
    readonly onSubmit: () => void;
    readonly children: ReactNode;
}

/**
 * A separately saved section of the document page. The server validates; the first field it
 * rejects receives focus, and the outcome is announced.
 */
export default function SectionForm({
    title,
    view,
    saveLabel,
    savedText,
    onSubmit,
    children,
}: SectionFormProps): ReactElement {
    const titleId = useId();
    const formRef = useFocusFirstInvalid<HTMLFormElement>(view.fieldErrors);
    const submit = (event: SubmitEvent<HTMLFormElement>): void => {
        event.preventDefault();
        // Saves are queued in order; a section already being saved is not sent twice.
        if (!view.isSaving) {
            onSubmit();
        }
    };
    return (
        <form
            ref={formRef}
            noValidate
            onSubmit={submit}
            aria-labelledby={titleId}
            className={cssClass(styles, 'form')}
        >
            <h2 id={titleId} className={cssClass(styles, 'sectionTitle')}>
                {title}
            </h2>
            {children}
            <SectionFeedback view={view} savedText={savedText} />
            <div className={cssClass(styles, 'actions')}>
                <FormActions saveLabel={saveLabel} isSaving={view.isSaving} />
            </div>
        </form>
    );
}
