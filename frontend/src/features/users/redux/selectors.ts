import type { UsersRootState, UsersState } from '@/features/users/types';

export const selectUsers = (state: UsersRootState): UsersState => state.users;
