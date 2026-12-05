import { combineReducers, configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware, { type SagaMiddleware } from 'redux-saga';
import { usersReducer } from '@/features/users';
import { rootSaga } from './rootSaga';

// Every feature module registers its reducer here, under the key its selectors expect.
const rootReducer = combineReducers({
    users: usersReducer,
});

export type RootState = ReturnType<typeof rootReducer>;

function makeStore(sagaMiddleware: SagaMiddleware, preloadedState?: Partial<RootState>) {
    return configureStore({
        reducer: rootReducer,
        // Side effects live in sagas, so the thunk middleware is not installed.
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ thunk: false }).concat(sagaMiddleware),
        ...(preloadedState ? { preloadedState } : {}),
    });
}

export type AppStore = ReturnType<typeof makeStore>;

/** Creates the store and starts the root saga. */
export function createAppStore(preloadedState?: Partial<RootState>): AppStore {
    const sagaMiddleware = createSagaMiddleware();
    const store = makeStore(sagaMiddleware, preloadedState);
    sagaMiddleware.run(rootSaga);
    return store;
}
export type AppDispatch = AppStore['dispatch'];
