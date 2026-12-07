import type { ReactElement } from 'react';
import { Label, ProgressBar as AriaProgressBar } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './ProgressBar.module.scss';

interface ProgressBarProps {
    /** The accessible and visible name, e.g. the file name. */
    readonly label: string;
    /** 0–100. */
    readonly percent: number;
    /** The visible value text, e.g. "45 %" or "12 of 100 done". */
    readonly valueText: string;
}

/** A named progress bar (role="progressbar") with its value as text. */
export default function ProgressBar({ label, percent, valueText }: ProgressBarProps): ReactElement {
    return (
        <AriaProgressBar
            className={cssClass(styles, 'root')}
            value={percent}
            valueLabel={valueText}
        >
            <div className={cssClass(styles, 'header')}>
                <Label className={cssClass(styles, 'label')}>{label}</Label>
                <span className={cssClass(styles, 'value')}>{valueText}</span>
            </div>
            <div className={cssClass(styles, 'track')}>
                <div
                    className={cssClass(styles, 'fill')}
                    style={{ width: `${String(percent)}%` }}
                />
            </div>
        </AriaProgressBar>
    );
}
