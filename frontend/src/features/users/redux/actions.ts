import { createAction } from '@reduxjs/toolkit';
import type { Credentials, User } from '@/features/users/types';

/** The app started: find out whether the browser still holds a valid session cookie. */
export const sessionCheckRequested = createAction('users/sessionCheckRequested');
/** The user submitted the sign-in form; handled by the login saga. */
export const loginRequested = createAction<Credentials>('users/loginRequested');
export const loginSucceeded = createAction<User>('users/loginSucceeded');
export const loginFailed = createAction<string>('users/loginFailed');
export const currentUserLoaded = createAction<User>('users/currentUserLoaded');
/** The user asked to sign out; handled by the logout saga. */
export const logoutRequested = createAction('users/logoutRequested');
/** The session is over: signed out, or the API answered 401. */
export const sessionEnded = createAction('users/sessionEnded');
