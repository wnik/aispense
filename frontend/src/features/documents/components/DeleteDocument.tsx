import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
    deleteCancelled,
    deleteConfirmed,
    deleteRequested,
} from '@/features/documents/redux/actions';
import { selectDeletion } from '@/features/documents/redux/selectors';
import Button from '@/shared/ui/button/Button';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog';

interface DeleteDocumentProps {
    readonly fileName: string;
}

/**
 * Deletes the document and its file after a confirmation (`DocumentDetail` then returns to the
 * Documents page).
 */
export default function DeleteDocument({ fileName }: DeleteDocumentProps): ReactElement {
    const dispatch = useDispatch();
    const deletion = useSelector(selectDeletion);
    return (
        <>
            <div>
                <Button variant="danger" onPress={() => dispatch(deleteRequested())}>
                    Delete document
                </Button>
            </div>
            <ConfirmDialog
                isOpen={deletion.isConfirming}
                title="Delete this document?"
                message={`${fileName} and its stored file will be deleted. This cannot be undone.`}
                confirmLabel="Delete"
                isPending={deletion.status === 'loading'}
                error={deletion.error}
                onConfirm={() => dispatch(deleteConfirmed())}
                onCancel={() => dispatch(deleteCancelled())}
            />
        </>
    );
}
