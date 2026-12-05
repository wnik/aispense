import { isAxiosError } from 'axios';
import type { SagaIterator } from 'redux-saga';
import { call, put, takeLatest, takeLeading } from 'typed-redux-saga';
import { fetchMe, login, logout } from '@/features/users/api';
import {
    currentUserLoaded,
    loginFailed,
    loginRequested,
    loginSucceeded,
    logoutRequested,
    sessionCheckRequested,
    sessionEnded,
} from './actions';

function loginErrorMessage(err: unknown): string {
    const data: unknown = isAxiosError(err) ? err.response?.data : undefined;
    const message =
        typeof data === 'object' && data !== null && 'message' in data ? data.message : undefined;
    return typeof message === 'string' ? message : 'Login failed';
}

function* checkSessionSaga(): SagaIterator {
    try {
        yield* put(currentUserLoaded(yield* call(fetchMe)));
    } catch {
        yield* put(sessionEnded());
    }
}

function* loadCurrentUser(): SagaIterator {
    try {
        yield* put(currentUserLoaded(yield* call(fetchMe)));
    } catch {
        // Keep the session even if /me fails; the cookie is valid.
    }
}

function* loginSaga({ payload: credentials }: ReturnType<typeof loginRequested>): SagaIterator {
    try {
        yield* call(login, credentials);
        yield* put(loginSucceeded({ email: credentials.email }));
    } catch (err) {
        yield* put(loginFailed(loginErrorMessage(err)));
        return;
    }
    yield* call(loadCurrentUser);
}

function* logoutSaga(): SagaIterator {
    try {
        yield* call(logout);
    } catch {
        // The cookie is gone or expired already; the session ends either way.
    }
    yield* put(sessionEnded());
}

/** Root saga of the module, started by the app's root saga. */
export function* usersSaga(): SagaIterator {
    yield* takeLatest(sessionCheckRequested.type, checkSessionSaga);
    // takeLatest: a second submit cancels the login still in progress.
    yield* takeLatest(loginRequested.type, loginSaga);
    // takeLeading: repeated clicks on "Log out" send one request.
    yield* takeLeading(logoutRequested.type, logoutSaga);
}
