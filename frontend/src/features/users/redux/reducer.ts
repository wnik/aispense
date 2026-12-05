import { createReducer } from '@reduxjs/toolkit';
import type { UsersState } from '@/features/users/types';
import {
    currentUserLoaded,
    loginFailed,
    loginRequested,
    loginSucceeded,
    sessionEnded,
} from './actions';

export const signedOut: UsersState = {
    sessionStatus: 'signedOut',
    currentUser: null,
    loginStatus: 'idle',
    loginError: null,
};

const usersReducer = createReducer<UsersState>(
    { ...signedOut, sessionStatus: 'checking' },
    (builder) => {
        builder
            .addCase(loginRequested, (state) => {
                state.loginStatus = 'loading';
                state.loginError = null;
            })
            .addCase(loginSucceeded, (state, { payload }) => {
                state.sessionStatus = 'signedIn';
                state.currentUser = payload;
                state.loginStatus = 'succeeded';
            })
            .addCase(loginFailed, (state, { payload }) => {
                state.loginStatus = 'failed';
                state.loginError = payload;
            })
            .addCase(currentUserLoaded, (state, { payload }) => {
                state.sessionStatus = 'signedIn';
                state.currentUser = payload;
            })
            .addCase(sessionEnded, () => signedOut);
    },
);

export default usersReducer;
