import type { SagaIterator } from 'redux-saga';
import { call, put, takeLatest, takeLeading } from 'typed-redux-saga';
import { fetchMe, login, logout } from '@/features/users/api';
import { toApiFailure } from '@/shared/api/apiFailure';
import {
    currentUserLoaded,
    loginFailed,
    loginRequested,
    loginSucceeded,
    logoutFailed,
    logoutRequested,
    sessionCheckFailed,
    sessionCheckRequested,
    sessionEnded,
} from './actions';

// The user-facing failure messages (D-4, D-5, D-6). The server's status text is never shown.
const WRONG_CREDENTIALS = 'Invalid credentials.';
const UNREACHABLE = 'Cannot reach the server. Check your connection and try again.';
const SERVER_ERROR = 'Something went wrong on our side. Please try again.';
const SESSION_CHECK_FAILED = "We couldn't check your session. Check your connection and try again.";
const LOGOUT_FAILED = 'Sign-out failed. You are still signed in. Try again.';

/** The sign-in error message: 401 → the server's message, no response → network, else generic. */
function loginErrorMessage(error: unknown): string {
    const failure = toApiFailure(error);
    switch (failure.kind) {
        case 'unauthorized':
            return failure.serverMessage ?? WRONG_CREDENTIALS;
        case 'unreachable':
            return UNREACHABLE;
        case 'server':
            return SERVER_ERROR;
    }
}

function* checkSessionSaga(): SagaIterator {
    try {
        yield* put(currentUserLoaded(yield* call(fetchMe)));
    } catch (error) {
        // A 401 means signed out; anything else is not an answer, so the user may retry.
        yield* put(
            toApiFailure(error).kind === 'unauthorized'
                ? sessionEnded()
                : sessionCheckFailed(SESSION_CHECK_FAILED),
        );
    }
}

function* loadCurrentUser(): SagaIterator {
    try {
        yield* put(currentUserLoaded(yield* call(fetchMe)));
    } catch {
        // The sign-in already succeeded: the email typed is shown until /users/me answers.
    }
}

function* loginSaga({ payload: credentials }: ReturnType<typeof loginRequested>): SagaIterator {
    try {
        yield* call(login, credentials);
        yield* put(loginSucceeded({ email: credentials.email }));
    } catch (error) {
        yield* put(loginFailed(loginErrorMessage(error)));
        return;
    }
    yield* call(loadCurrentUser);
}

function* logoutSaga(): SagaIterator {
    try {
        yield* call(logout);
    } catch (error) {
        // Only a success or a 401 (the session is already gone) ends the session (D-5).
        if (toApiFailure(error).kind !== 'unauthorized') {
            yield* put(logoutFailed(LOGOUT_FAILED));
            return;
        }
    }
    yield* put(sessionEnded());
}

/** Root saga of the module, started by the app's root saga. */
export function* usersSaga(): SagaIterator {
    // takeLatest: a retried session check supersedes a stale one.
    yield* takeLatest(sessionCheckRequested.type, checkSessionSaga);
    // takeLeading: a second submit while signing in is ignored, so one request is sent.
    yield* takeLeading(loginRequested.type, loginSaga);
    // takeLeading: repeated "Sign out" while pending sends one request.
    yield* takeLeading(logoutRequested.type, logoutSaga);
}
