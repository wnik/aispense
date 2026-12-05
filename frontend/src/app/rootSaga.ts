import type { SagaIterator } from 'redux-saga';
import { all, call } from 'redux-saga/effects';
import { usersSaga } from '@/features/users';

// Every feature module registers its root saga here; each runs independently.
export function* rootSaga(): SagaIterator {
    yield all([call(usersSaga)]);
}
