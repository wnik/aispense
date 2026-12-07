import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { listRequested, moreRequested } from '@/features/documents/redux/actions';
import {
    selectDeletion,
    selectList,
    selectListEntries,
    selectSummary,
} from '@/features/documents/redux/selectors';
import type { DocumentsState } from '@/features/documents/types';
import LiveRegion from '@/shared/ui/live-region/LiveRegion';
import { cssClass } from '@/shared/ui/styles/cssClass';
import ToggleSwitch from '@/shared/ui/toggle-switch/ToggleSwitch';
import DocumentsListBody from './DocumentsListBody';
import styles from './DocumentsView.module.scss';

interface DocumentsViewProps {
    /** Where new documents come from (the upload drop zone), shown above the list. */
    readonly uploadArea: ReactNode;
}

const FILTER_LABEL = 'Only documents needing details';

function filterLabel(summary: DocumentsState['summary']): string {
    if (summary === null) {
        return FILTER_LABEL;
    }
    return `${FILTER_LABEL} (${String(summary.draftCount)}${summary.capped ? '+' : ''})`;
}

/** The Documents page content: uploads, the drafts filter with its count and the list. */
export default function DocumentsView({ uploadArea }: DocumentsViewProps): ReactElement {
    const dispatch = useDispatch();
    const list = useSelector(selectList);
    const entries = useSelector(selectListEntries);
    const summary = useSelector(selectSummary);
    const { deletedName } = useSelector(selectDeletion);
    const [draftsOnly, setDraftsOnly] = useState(false);
    useEffect(() => {
        dispatch(listRequested({ draftsOnly }));
    }, [dispatch, draftsOnly]);
    return (
        <div className={cssClass(styles, 'root')}>
            {uploadArea}
            <section aria-labelledby="documents-list-title" className={cssClass(styles, 'list')}>
                <div className={cssClass(styles, 'toolbar')}>
                    <h2 id="documents-list-title" className={cssClass(styles, 'title')}>
                        Your documents
                    </h2>
                    <ToggleSwitch
                        label={filterLabel(summary)}
                        isSelected={draftsOnly}
                        onChange={setDraftsOnly}
                    />
                </div>
                <LiveRegion message={deletedName === null ? '' : `${deletedName} was deleted.`} />
                <DocumentsListBody
                    list={list}
                    entries={entries}
                    onRetry={() => dispatch(listRequested({ draftsOnly }))}
                    onMore={() => dispatch(moreRequested())}
                />
            </section>
        </div>
    );
}
