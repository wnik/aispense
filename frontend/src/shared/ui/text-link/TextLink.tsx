import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './TextLink.module.scss';

interface TextLinkProps {
    readonly to: string;
    readonly children: ReactNode;
}

/** A link to another page of the app (client-side navigation). */
export default function TextLink({ to, children }: TextLinkProps): ReactElement {
    return (
        <Link to={to} className={cssClass(styles, 'root')}>
            {children}
        </Link>
    );
}
