import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { loginRequested } from '@/features/users/redux/actions';
import { selectUsers } from '@/features/users/redux/selectors';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import LoadingStatus from '@/shared/ui/loading-status/LoadingStatus';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import styles from './LoginForm.module.scss';

const SIGNING_IN = 'Signing in…';

/** The sign-in form. The password lives only here and in the request the saga sends. */
export default function LoginForm(): ReactElement {
    const dispatch = useDispatch();
    const { loginStatus, loginError } = useSelector(selectUsers);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const loading = loginStatus === 'loading';

    const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
        event.preventDefault();
        if (!loading) {
            dispatch(loginRequested({ email, password }));
        }
    };

    return (
        <form onSubmit={handleSubmit} className={cssClass(styles, 'root')}>
            <TextField
                label="Email"
                type="email"
                autoComplete="email"
                isRequired
                value={email}
                onChange={setEmail}
            />
            <TextField
                label="Password"
                type="password"
                autoComplete="current-password"
                isRequired
                value={password}
                onChange={setPassword}
            />
            <Button type="submit" isDisabled={loading}>
                {loading ? SIGNING_IN : 'Sign in'}
            </Button>
            {loading ? <LoadingStatus message={SIGNING_IN} /> : null}
            {loginError === null ? null : <Alert message={loginError} />}
        </form>
    );
}
