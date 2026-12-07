import { FileText, Filter } from 'lucide-react';
import { useEffect, useRef, type ReactElement } from 'react';
import type { DocumentsState, DocumentSummaryDto } from '@/features/documents/types';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import EmptyState from '@/shared/ui/empty-state/EmptyState';
import LiveRegion from '@/shared/ui/live-region/LiveRegion';
import LoadingStatus from '@/shared/ui/loading-status/LoadingStatus';
import { cssClass } from '@/shared/ui/styles/cssClass';
import DocumentList from './DocumentList';
import styles from './DocumentsView.module.scss';

interface DocumentsListBodyProps {
    readonly list: DocumentsState['list'];
    readonly entries: readonly DocumentSummaryDto[];
    readonly onRetry: () => void;
    readonly onMore: () => void;
}

function EmptyList({ draftsOnly }: { readonly draftsOnly: boolean }): ReactElement {
    return draftsOnly ? (
        <EmptyState
            icon={Filter}
            title="No documents need details"
            text="Every document has its details. Turn off the filter to see all documents."
        />
    ) : (
        <EmptyState
            icon={FileText}
            title="No documents yet"
            text="Upload receipts, invoices or bills above. Each file becomes a document whose details you can complete later."
        />
    );
}

/** "Load more" while pages remain; then a focusable end-of-list note that takes over focus. */
function MoreControl({
    list,
    onMore,
}: Pick<DocumentsListBodyProps, 'list' | 'onMore'>): ReactElement {
    const endRef = useRef<HTMLParagraphElement>(null);
    const hasMore = list.nextCursor !== null;
    const loadedMore = list.moreStatus === 'succeeded';
    useEffect(() => {
        if (!hasMore && loadedMore) {
            endRef.current?.focus();
        }
    }, [hasMore, loadedMore]);
    if (!hasMore) {
        return (
            <p ref={endRef} tabIndex={-1} className={cssClass(styles, 'end')}>
                All documents are shown.
            </p>
        );
    }
    return (
        <Button variant="secondary" onPress={onMore}>
            {list.moreStatus === 'loading' ? 'Loading more…' : 'Load more'}
        </Button>
    );
}

/** The list area by state: loading, error with retry, empty, filtered-empty or the entries. */
export default function DocumentsListBody({
    list,
    entries,
    onRetry,
    onMore,
}: DocumentsListBodyProps): ReactElement {
    if (list.status === 'idle' || list.status === 'loading') {
        return <LoadingStatus message="Loading documents…" />;
    }
    if (list.status === 'failed') {
        const retry = (
            <Button variant="secondary" onPress={onRetry}>
                Try again
            </Button>
        );
        return <Alert message={list.error ?? ''} action={retry} />;
    }
    if (entries.length === 0) {
        return <EmptyList draftsOnly={list.draftsOnly} />;
    }
    return (
        <>
            <DocumentList entries={entries} />
            <LiveRegion message={`${String(entries.length)} documents shown.`} />
            {list.moreStatus === 'failed' && list.error !== null ? (
                <Alert message={list.error} />
            ) : null}
            <MoreControl list={list} onMore={onMore} />
        </>
    );
}
