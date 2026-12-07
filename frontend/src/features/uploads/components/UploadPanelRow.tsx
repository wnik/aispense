import type { ReactElement } from 'react';
import { REASON_TEXT, UPLOAD_MAX_ATTEMPTS, type UploadItem } from '@/features/uploads/types';
import Button from '@/shared/ui/button/Button';
import ProgressBar from '@/shared/ui/progress-bar/ProgressBar';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './UploadPanel.module.scss';

interface UploadPanelRowProps {
    readonly item: UploadItem;
    readonly onRetry: (id: string) => void;
}

/** Where the file is, as text (never colour alone). */
function stateText({ state, percent, attempt }: UploadItem): string {
    switch (state) {
        case 'waiting':
            return 'Waiting';
        case 'uploading':
            return attempt > 1
                ? `${String(percent)} %, attempt ${String(attempt)} of ${String(UPLOAD_MAX_ATTEMPTS)}`
                : `${String(percent)} %`;
        case 'done':
            return 'Done';
        case 'failed':
            return 'Failed';
        case 'rejected':
            return 'Refused';
    }
}

/** One file of the batch: its named progress bar, why it stopped, and "Retry" when it failed. */
export default function UploadPanelRow({ item, onRetry }: UploadPanelRowProps): ReactElement {
    return (
        <>
            <ProgressBar label={item.fileName} percent={item.percent} valueText={stateText(item)} />
            {item.reason === null ? null : (
                <p className={cssClass(styles, 'reason')}>{REASON_TEXT[item.reason]}</p>
            )}
            {item.state === 'failed' ? (
                <Button
                    variant="secondary"
                    accessibleName={`Retry ${item.fileName}`}
                    onPress={() => {
                        onRetry(item.id);
                    }}
                >
                    Retry
                </Button>
            ) : null}
        </>
    );
}
