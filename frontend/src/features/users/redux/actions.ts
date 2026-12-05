import { createAction } from '@reduxjs/toolkit';
import type { Credentials, User } from '@/features/users/types';

/** The app started or the user asked to retry: find out whether the browser holds a session. */
export const sessionCheckRequested = createAction('users/sessionCheckRequested');
/** The session check got no usable answer; the payload is the message to show. */
export const sessionCheckFailed = createAction<string>('users/sessionCheckFailed');
/** The user submitted the sign-in form; handled by the login saga. */
export const loginRequested = createAction<Credentials>('users/loginRequested');
export const loginSucceeded = createAction<User>('users/loginSucceeded');
export const loginFailed = createAction<string>('users/loginFailed');
export const currentUserLoaded = createAction<User>('users/currentUserLoaded');
/** The user asked to sign out; handled by the logout saga. */
export const logoutRequested = createAction('users/logoutRequested');
/** Signing out failed; the user stays signed in. The payload is the message to show. */
export const logoutFailed = createAction<string>('users/logoutFailed');
/** The session is over: signed out, or the API answered 401. */
export const sessionEnded = createAction('users/sessionEnded');
