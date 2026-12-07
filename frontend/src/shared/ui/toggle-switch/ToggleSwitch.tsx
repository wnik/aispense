import type { ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './ToggleSwitch.module.scss';

interface ToggleSwitchProps {
    readonly label: string;
    readonly isSelected: boolean;
    readonly onChange: (isSelected: boolean) => void;
}

/** An on/off switch (a native checkbox with role="switch") with a visible label; Space toggles it. */
export default function ToggleSwitch({
    label,
    isSelected,
    onChange,
}: ToggleSwitchProps): ReactElement {
    return (
        <label className={cssClass(styles, 'root')}>
            <input
                className={cssClass(styles, 'input')}
                type="checkbox"
                role="switch"
                checked={isSelected}
                onChange={(event) => {
                    onChange(event.target.checked);
                }}
            />
            <span aria-hidden="true" className={cssClass(styles, 'track')}>
                <span className={cssClass(styles, 'thumb')} />
            </span>
            {label}
        </label>
    );
}
