import type { SessionStatus, User, UsersRootState, UsersState } from '@/features/users/types';

export const selectUsers = (state: UsersRootState): UsersState => state.users;

export const selectSessionStatus = (state: UsersRootState): SessionStatus =>
    state.users.sessionStatus;

export const selectCurrentUser = (state: UsersRootState): User | null => state.users.currentUser;
