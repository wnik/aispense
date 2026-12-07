import type { ReactElement } from 'react';
import type { SectionView } from '@/features/documents/redux/selectors';
import Alert from '@/shared/ui/alert/Alert';
import LiveRegion from '@/shared/ui/live-region/LiveRegion';

interface SectionFeedbackProps {
    readonly view: SectionView;
    /** Announced politely once the section is saved, e.g. "Details saved." */
    readonly savedText: string;
}

/** The outcome of saving a section: an alert for a failure, a polite note for a success. */
export default function SectionFeedback({ view, savedText }: SectionFeedbackProps): ReactElement {
    const hasFieldErrors = Object.keys(view.fieldErrors).length > 0;
    return (
        <>
            {view.error === null ? null : <Alert message={view.error} />}
            {hasFieldErrors ? (
                <Alert message="Some values need your attention. See the marked fields." />
            ) : null}
            <LiveRegion message={view.isSaved ? savedText : ''} />
        </>
    );
}
