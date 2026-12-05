/** Sign-in form input, sent to POST /api/login_check. */
export interface Credentials {
    email: string;
    password: string;
}

/** The signed-in user, as returned by GET /api/me. */
export interface User {
    email: string;
    roles?: string[];
}

/** 'checking' until GET /api/me answers on start-up: the JWT cookie is invisible to JavaScript. */
export type SessionStatus = 'checking' | 'signedIn' | 'signedOut';

export type LoginStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export interface UsersState {
    sessionStatus: SessionStatus;
    currentUser: User | null;
    loginStatus: LoginStatus;
    loginError: string | null;
}

/** The part of the application state this module owns, under the key `users`. */
export interface UsersRootState {
    users: UsersState;
}
