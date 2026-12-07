import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { finishedDismissed, uploadRetryRequested } from '@/features/uploads/redux/actions';
import { selectPanelRows, selectUploadSummary } from '@/features/uploads/redux/selectors';
import { ANNOUNCE_INTERVAL_MS, type UploadSummary } from '@/features/uploads/types';
import Button from '@/shared/ui/button/Button';
import LiveRegion from '@/shared/ui/live-region/LiveRegion';
import ProgressBar from '@/shared/ui/progress-bar/ProgressBar';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './UploadPanel.module.scss';
import UploadPanelList from './UploadPanelList';

function summaryText({ total, done, waiting, uploading, failed, rejected }: UploadSummary): string {
    const active = waiting + uploading;
    return `${String(done)} of ${String(total)} uploaded, ${String(active)} in progress, ${String(failed)} failed, ${String(rejected)} refused.`;
}

/** The summary for screen readers: at most every few seconds while files move, at once at the end. */
function useAnnouncement(text: string, isActive: boolean): string {
    const latest = useRef(text);
    const [periodic, setPeriodic] = useState(text);
    useEffect(() => {
        latest.current = text;
    }, [text]);
    useEffect(() => {
        if (!isActive) {
            return undefined;
        }
        const timer = setInterval(() => {
            setPeriodic(latest.current);
        }, ANNOUNCE_INTERVAL_MS);
        return () => {
            clearInterval(timer);
        };
    }, [isActive]);
    return isActive ? periodic : text;
}

/**
 * The background uploads of this session, visible on every page: a total, one row per file
 * (bounded), "Retry" for failed files and "Dismiss finished". Hidden while there is nothing.
 */
export default function UploadPanel(): ReactElement | null {
    const dispatch = useDispatch();
    const summary = useSelector(selectUploadSummary);
    const rows = useSelector(selectPanelRows);
    const [isExpanded, setIsExpanded] = useState(true);
    const titleId = useId();
    const listId = useId();
    const isActive = summary.waiting + summary.uploading > 0;
    const announcement = useAnnouncement(summaryText(summary), isActive);
    const retry = useCallback((id: string) => dispatch(uploadRetryRequested(id)), [dispatch]);
    if (summary.total === 0) {
        return null;
    }
    const finished = summary.done + summary.failed + summary.rejected;
    return (
        <section aria-labelledby={titleId} className={cssClass(styles, 'root')}>
            <div className={cssClass(styles, 'header')}>
                <h2 id={titleId} className={cssClass(styles, 'title')}>
                    Uploads
                </h2>
                <Button
                    variant="ghost"
                    disclosure={{ isExpanded, controls: listId }}
                    onPress={() => {
                        setIsExpanded(!isExpanded);
                    }}
                >
                    {isExpanded ? 'Hide files' : 'Show files'}
                </Button>
                <Button variant="secondary" onPress={() => dispatch(finishedDismissed())}>
                    Dismiss finished
                </Button>
            </div>
            <ProgressBar
                label="All uploads"
                percent={Math.round((finished / summary.total) * 100)}
                valueText={`${String(summary.done)} of ${String(summary.total)} uploaded`}
            />
            <LiveRegion message={announcement} />
            {isExpanded ? (
                <UploadPanelList
                    id={listId}
                    rows={rows}
                    hiddenCount={summary.total - rows.length}
                    onRetry={retry}
                />
            ) : null}
        </section>
    );
}
