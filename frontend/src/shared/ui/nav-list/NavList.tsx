import type { ReactElement } from 'react';
import { NavLink } from 'react-router';
import { cssClass } from '@/shared/ui/styles/cssClass';
import type { NavItem } from './navItem';
import styles from './NavList.module.scss';

interface NavListProps {
    readonly items: readonly NavItem[];
    /** Called when a destination is chosen, e.g. to close the mobile menu. */
    readonly onNavigate?: (() => void) | undefined;
}

/** The main navigation landmark; the current page's link carries aria-current="page". */
export default function NavList({ items, onNavigate }: NavListProps): ReactElement {
    return (
        <nav aria-label="Main" className={cssClass(styles, 'root')}>
            <ul className={cssClass(styles, 'list')}>
                {items.map(({ to, label, icon: Icon }) => (
                    <li key={to}>
                        <NavLink
                            to={to}
                            end
                            className={cssClass(styles, 'link')}
                            {...(onNavigate ? { onClick: onNavigate } : {})}
                        >
                            <Icon aria-hidden="true" />
                            {label}
                        </NavLink>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
