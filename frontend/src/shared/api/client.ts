import axios, { isAxiosError } from 'axios';

/**
 * The HTTP client every feature's API module uses. Authentication is an HttpOnly cookie
 * the browser attaches to same-origin requests, so no token is handled here.
 */
export const api = axios.create({
    baseURL: '/api',
});

export interface Session {
    onUnauthorized: () => void;
    /** Paths whose 401 means bad input (e.g. wrong credentials), not an expired session. */
    publicPaths?: readonly string[];
}

/**
 * Connects the API client to the session: reports an expired session (401).
 * The client knows no feature or store, so it stays reusable and testable.
 */
export function connectSession({ onUnauthorized, publicPaths = [] }: Session): void {
    api.interceptors.response.use(
        (response) => response,
        (error: unknown) => {
            if (
                isAxiosError(error) &&
                error.response?.status === 401 &&
                !publicPaths.includes(error.config?.url ?? '')
            ) {
                onUnauthorized();
            }
            return Promise.reject(error instanceof Error ? error : new Error(String(error)));
        },
    );
}
