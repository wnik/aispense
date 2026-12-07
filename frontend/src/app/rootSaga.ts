import type { SagaIterator } from 'redux-saga';
import { all, call } from 'redux-saga/effects';
import { categoriesSaga } from '@/features/categories';
import { documentsSaga } from '@/features/documents';
import { uploadsSaga } from '@/features/uploads';
import { usersSaga } from '@/features/users';
import { vendorsSaga } from '@/features/vendors';

// Every feature module registers its root saga here; each runs independently.
export function* rootSaga(): SagaIterator {
    yield all([
        call(usersSaga),
        call(categoriesSaga),
        call(vendorsSaga),
        call(documentsSaga),
        call(uploadsSaga),
    ]);
}
