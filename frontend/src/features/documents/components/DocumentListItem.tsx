import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { categoryRefLabel } from '@/features/categories';
import { documentPath, KIND_LABELS, type DocumentSummaryDto } from '@/features/documents/types';
import { formatDateTime } from '@/shared/lib/date';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentListItem.module.scss';
import DocumentStatusBadge from './DocumentStatusBadge';

interface DocumentListItemProps {
    readonly entry: DocumentSummaryDto;
}

/** What a complete document shows: what was bought, where, when and for how much. */
function ExpenseFacts({ entry }: DocumentListItemProps): ReactElement {
    return (
        <>
            <p className={cssClass(styles, 'title')}>
                {entry.vendor?.name}
                <span className={cssClass(styles, 'amount')}>
                    {entry.amount} {entry.currency}
                </span>
            </p>
            <p className={cssClass(styles, 'meta')}>
                {[
                    entry.expenseDate,
                    entry.category === null ? null : categoryRefLabel(entry.category),
                    KIND_LABELS[entry.kind],
                ]
                    .filter((part) => part !== null)
                    .join(' · ')}
            </p>
        </>
    );
}

/** What a draft shows: the file, when it came and what kind of document it is. */
function DraftFacts({ entry }: DocumentListItemProps): ReactElement {
    return (
        <>
            <p className={cssClass(styles, 'title')}>{entry.fileName}</p>
            <p className={cssClass(styles, 'meta')}>
                {KIND_LABELS[entry.kind]} · uploaded {formatDateTime(entry.uploadedAt)}
            </p>
        </>
    );
}

/** One document of the list: its status as text and icon, its facts and the way to open it. */
export default function DocumentListItem({ entry }: DocumentListItemProps): ReactElement {
    const isComplete = entry.status === 'complete';
    const action = entry.status === 'details_missing' ? 'Complete details' : 'Open';
    return (
        <article className={cssClass(styles, 'root')}>
            <DocumentStatusBadge status={entry.status} />
            <div className={cssClass(styles, 'facts')}>
                {isComplete ? <ExpenseFacts entry={entry} /> : <DraftFacts entry={entry} />}
            </div>
            <Link
                to={documentPath(entry.id)}
                className={cssClass(styles, 'action')}
                aria-label={`${action}: ${entry.fileName}`}
            >
                {action}
            </Link>
        </article>
    );
}
