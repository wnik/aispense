import type { ReactElement } from 'react';
import { statusLabel, type DocumentStatus } from '@/features/documents/types';
import StatusBadge, { type StatusTone } from '@/shared/ui/status-badge/StatusBadge';

interface DocumentStatusBadgeProps {
    readonly status: DocumentStatus;
}

function toneOf(status: DocumentStatus): StatusTone {
    if (status === 'details_missing') {
        return 'attention';
    }
    return status === 'complete' ? 'done' : 'neutral';
}

/** The status of a document as a badge; a status this version does not know reads neutrally. */
export default function DocumentStatusBadge({ status }: DocumentStatusBadgeProps): ReactElement {
    return <StatusBadge label={statusLabel(status)} tone={toneOf(status)} />;
}
