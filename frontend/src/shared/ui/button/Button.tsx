import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './Button.module.scss';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
    readonly children: ReactNode;
    readonly variant?: ButtonVariant;
    readonly type?: 'button' | 'submit';
    readonly isDisabled?: boolean;
    readonly icon?: LucideIcon;
    readonly onPress?: () => void;
    /** A longer accessible name when the visible text alone is ambiguous (e.g. "Remove item 2"). */
    readonly accessibleName?: string;
    /** For a button that shows and hides a region: its state (aria-expanded) and the region's id. */
    readonly disclosure?: { readonly isExpanded: boolean; readonly controls: string };
}

/** A button with keyboard, pointer and focus behaviour from React Aria; variants by data attribute. */
export default function Button({
    children,
    variant = 'primary',
    type = 'button',
    isDisabled = false,
    icon: Icon,
    onPress,
    accessibleName,
    disclosure,
}: ButtonProps): ReactElement {
    return (
        <AriaButton
            className={cssClass(styles, 'root')}
            data-variant={variant}
            type={type}
            isDisabled={isDisabled}
            {...(onPress ? { onPress } : {})}
            {...(accessibleName === undefined ? {} : { 'aria-label': accessibleName })}
            {...(disclosure === undefined
                ? {}
                : { 'aria-expanded': disclosure.isExpanded, 'aria-controls': disclosure.controls })}
        >
            {Icon ? <Icon aria-hidden="true" /> : null}
            {children}
        </AriaButton>
    );
}
