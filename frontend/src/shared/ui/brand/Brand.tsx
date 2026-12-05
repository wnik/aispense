import { Wallet } from 'lucide-react';
import type { ReactElement } from 'react';
import { APP_NAME } from '@/shared/ui/page/appName';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './Brand.module.scss';

/** The product mark shown in every banner. */
export default function Brand(): ReactElement {
    return (
        <span className={cssClass(styles, 'root')}>
            <Wallet aria-hidden="true" />
            {APP_NAME}
        </span>
    );
}
