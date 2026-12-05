import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { loginRequested } from '@/features/users/redux/actions';
import { selectUsers } from '@/features/users/redux/selectors';

export default function LoginForm(): ReactElement {
    const dispatch = useDispatch();
    const { loginStatus, loginError } = useSelector(selectUsers);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const loading = loginStatus === 'loading';

    const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();
        dispatch(loginRequested({ email, password }));
    };

    return (
        <form onSubmit={handleSubmit}>
            <label>
                Email
                <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                        setEmail(e.target.value);
                    }}
                />
            </label>
            <label>
                Password
                <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                        setPassword(e.target.value);
                    }}
                />
            </label>
            <button type="submit" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign in'}
            </button>
            {loginError ? (
                <p className="error" role="alert">
                    {loginError}
                </p>
            ) : null}
        </form>
    );
}
