import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './Button.module.scss';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

interface ButtonProps {
    readonly children: ReactNode;
    readonly variant?: ButtonVariant;
    readonly type?: 'button' | 'submit';
    readonly isDisabled?: boolean;
    readonly icon?: LucideIcon;
    readonly onPress?: () => void;
}

/** A button with keyboard, pointer and focus behaviour from React Aria; variants by data attribute. */
export default function Button({
    children,
    variant = 'primary',
    type = 'button',
    isDisabled = false,
    icon: Icon,
    onPress,
}: ButtonProps): ReactElement {
    return (
        <AriaButton
            className={cssClass(styles, 'root')}
            data-variant={variant}
            type={type}
            isDisabled={isDisabled}
            {...(onPress ? { onPress } : {})}
        >
            {Icon ? <Icon aria-hidden="true" /> : null}
            {children}
        </AriaButton>
    );
}
