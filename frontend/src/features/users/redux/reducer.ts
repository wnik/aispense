import { createReducer } from '@reduxjs/toolkit';
import type { UsersState } from '@/features/users/types';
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

const signedOut: UsersState = {
    sessionStatus: 'signedOut',
    sessionError: null,
    currentUser: null,
    loginStatus: 'idle',
    loginError: null,
    logoutStatus: 'idle',
    logoutError: null,
};

const usersReducer = createReducer<UsersState>(
    { ...signedOut, sessionStatus: 'checking' },
    (builder) => {
        builder
            .addCase(sessionCheckRequested, (state) => {
                state.sessionStatus = 'checking';
                state.sessionError = null;
            })
            .addCase(sessionCheckFailed, (state, { payload }) => {
                state.sessionStatus = 'checkFailed';
                state.sessionError = payload;
            })
            .addCase(loginRequested, (state) => {
                state.loginStatus = 'loading';
                state.loginError = null;
            })
            .addCase(loginSucceeded, (state, { payload }) => {
                state.sessionStatus = 'signedIn';
                state.currentUser = payload;
                state.loginStatus = 'idle';
            })
            .addCase(loginFailed, (state, { payload }) => {
                state.loginStatus = 'failed';
                state.loginError = payload;
            })
            .addCase(currentUserLoaded, (state, { payload }) => {
                state.sessionStatus = 'signedIn';
                state.currentUser = payload;
            })
            .addCase(logoutRequested, (state) => {
                state.logoutStatus = 'loading';
                state.logoutError = null;
            })
            .addCase(logoutFailed, (state, { payload }) => {
                state.logoutStatus = 'failed';
                state.logoutError = payload;
            })
            .addCase(sessionEnded, () => signedOut);
    },
);

export default usersReducer;
