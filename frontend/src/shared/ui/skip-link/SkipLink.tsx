import type { ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import { MAIN_CONTENT_ID } from './mainContentId';
import styles from './SkipLink.module.scss';

/** The first focusable element: hidden until focused, it jumps over the banner and navigation. */
export default function SkipLink(): ReactElement {
    return (
        <a href={`#${MAIN_CONTENT_ID}`} className={cssClass(styles, 'root')}>
            Skip to main content
        </a>
    );
}
