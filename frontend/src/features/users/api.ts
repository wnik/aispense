import { api } from '@/shared/api/client';
import type { Credentials, User } from './types';

// The JWT lives in an HttpOnly cookie that the backend sets and deletes; the browser sends
// it with every same-origin request. This code never reads or stores the token.

export const SESSIONS_PATH = '/sessions';
export const CURRENT_SESSION_PATH = '/sessions/current';
export const CURRENT_USER_PATH = '/users/me';

/** Paths whose 401 is an answer to the request itself, not a sign that the session expired. */
export const PUBLIC_PATHS: readonly string[] = [SESSIONS_PATH, CURRENT_SESSION_PATH];

/** POST /api/sessions: the backend answers 204 and sets the JWT cookie. */
export async function login(credentials: Credentials): Promise<void> {
    await api.post(SESSIONS_PATH, credentials);
}

/** DELETE /api/sessions/current: the backend answers 204 and deletes the JWT cookie. */
export async function logout(): Promise<void> {
    await api.delete(CURRENT_SESSION_PATH);
}

/** GET /api/users/me: the signed-in user's profile; 401 when there is no valid session. */
export async function fetchMe(): Promise<User> {
    const res = await api.get<User>(CURRENT_USER_PATH);
    return res.data;
}
