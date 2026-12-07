import type { SagaIterator } from 'redux-saga';
import { call, put, select, takeLeading } from 'typed-redux-saga';
import { createCategory, fetchCategories } from '@/features/categories/api';
import { fieldErrorsOf, toApiFailure } from '@/shared/api/apiFailure';
import { callAbortable } from '@/shared/api/callAbortable';
import { failureMessage } from '@/shared/api/failureMessage';
import {
    categoriesFailed,
    categoriesLoaded,
    categoriesRequested,
    categoryCreated,
    categoryCreateFailed,
    categoryCreateRejected,
    categoryCreateRequested,
} from './actions';
import { selectCategories } from './selectors';

const PARENT_GONE = 'The parent category no longer exists. Choose another one.';
const LOAD_FAILED = "We couldn't load the categories.";

function* loadCategories(): SagaIterator {
    try {
        yield* put(categoriesLoaded(yield* callAbortable(fetchCategories)));
    } catch (error) {
        yield* put(categoriesFailed(`${LOAD_FAILED} ${failureMessage(toApiFailure(error))}`));
    }
}

function* loadOnce(): SagaIterator {
    const { status } = yield* select(selectCategories);
    if (status !== 'succeeded') {
        yield* call(loadCategories);
    }
}

function* create({ payload }: ReturnType<typeof categoryCreateRequested>): SagaIterator {
    try {
        yield* put(categoryCreated(yield* call(createCategory, payload)));
    } catch (error) {
        const failure = toApiFailure(error);
        if (failure.kind === 'validation') {
            yield* put(categoryCreateRejected(fieldErrorsOf(failure)));
        } else if (failure.kind === 'notFound') {
            yield* put(categoryCreateRejected({ parentId: PARENT_GONE }));
            yield* call(loadCategories);
        } else {
            yield* put(categoryCreateFailed(failureMessage(failure)));
        }
    }
}

/** Root saga of the module, started by the app's root saga. */
export function* categoriesSaga(): SagaIterator {
    // takeLeading: every picker asks on mount; the list is loaded once per session.
    yield* takeLeading(categoriesRequested.type, loadOnce);
    // takeLeading: a second "Add" while saving sends no second request.
    yield* takeLeading(categoryCreateRequested.type, create);
}
