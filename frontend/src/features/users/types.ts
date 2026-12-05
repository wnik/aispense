/** Sign-in form input, sent to POST /api/sessions. Never kept in the store. */
export interface Credentials {
    email: string;
    password: string;
}

/** The signed-in user, as returned by GET /api/users/me. */
export interface User {
    email: string;
    roles?: string[];
}

/**
 * 'checking' until GET /api/users/me answers on start-up (the JWT cookie is invisible to JavaScript);
 * 'checkFailed' when it could not answer (no response or a server error), which is not signed out.
 */
export type SessionStatus = 'checking' | 'checkFailed' | 'signedIn' | 'signedOut';

export type LoginStatus = 'idle' | 'loading' | 'failed';

export type LogoutStatus = 'idle' | 'loading' | 'failed';

export interface UsersState {
    sessionStatus: SessionStatus;
    /** The message shown while the session check has failed. */
    sessionError: string | null;
    currentUser: User | null;
    loginStatus: LoginStatus;
    loginError: string | null;
    logoutStatus: LogoutStatus;
    logoutError: string | null;
}

/** The part of the application state this module owns, under the key `users`. */
export interface UsersRootState {
    users: UsersState;
}
