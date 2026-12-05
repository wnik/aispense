import { api } from '@/shared/api/client';
import type { Credentials, User } from './types';

// The JWT lives in an HttpOnly cookie that the backend sets and deletes; the browser sends
// it with every same-origin request. This code never reads or stores the token.

export const LOGIN_PATH = '/login_check';
export const LOGOUT_PATH = '/logout';
export const ME_PATH = '/me';

/** Paths whose 401 is an answer to the request itself, not a sign that the session expired. */
export const PUBLIC_PATHS: readonly string[] = [LOGIN_PATH, LOGOUT_PATH];

/** POST /api/login_check: the backend answers 204 and sets the JWT cookie. */
export async function login(credentials: Credentials): Promise<void> {
    await api.post(LOGIN_PATH, credentials);
}

/** POST /api/logout: the backend deletes the JWT cookie. */
export async function logout(): Promise<void> {
    await api.post(LOGOUT_PATH);
}

/** GET /api/me: the signed-in user's profile; 401 when there is no valid session. */
export async function fetchMe(): Promise<User> {
    const res = await api.get<User>(ME_PATH);
    return res.data;
}
