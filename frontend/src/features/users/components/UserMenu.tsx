import { CircleUser, LogOut } from 'lucide-react';
import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { logoutRequested } from '@/features/users/redux/actions';
import { selectCurrentUser, selectUsers } from '@/features/users/redux/selectors';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import LoadingStatus from '@/shared/ui/loading-status/LoadingStatus';
import PopoverDialog from '@/shared/ui/popover-dialog/PopoverDialog';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './UserMenu.module.scss';

/** The account menu: who is signed in, and "Sign out" with its loading and error states. */
export default function UserMenu(): ReactElement {
    const dispatch = useDispatch();
    const user = useSelector(selectCurrentUser);
    const { logoutStatus, logoutError } = useSelector(selectUsers);
    const loading = logoutStatus === 'loading';

    return (
        <PopoverDialog triggerLabel="Account" triggerIcon={CircleUser}>
            <p className={cssClass(styles, 'signedInAs')}>
                Signed in as <span className={cssClass(styles, 'email')}>{user?.email}</span>
            </p>
            <Button
                variant="secondary"
                icon={LogOut}
                isDisabled={loading}
                onPress={() => dispatch(logoutRequested())}
            >
                Sign out
            </Button>
            {loading ? <LoadingStatus message="Signing out…" /> : null}
            {logoutError === null ? null : <Alert message={logoutError} />}
        </PopoverDialog>
    );
}
