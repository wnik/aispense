import { useCallback, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { isDocumentKind, KIND_OPTIONS } from '@/features/documents';
import { batchKindChanged, filesSelected } from '@/features/uploads/redux/actions';
import { selectBatchKind } from '@/features/uploads/redux/selectors';
import { ACCEPTED_TYPES } from '@/features/uploads/types';
import FileDropZone from '@/shared/ui/file-drop-zone/FileDropZone';
import SelectField from '@/shared/ui/select-field/SelectField';

/** Where the user adds documents: the kind of the next files, then many files at once. */
export default function UploadDropZone(): ReactElement {
    const dispatch = useDispatch();
    const kind = useSelector(selectBatchKind);
    const onFiles = useCallback(
        (files: File[]) => {
            if (files.length > 0) {
                dispatch(filesSelected(files));
            }
        },
        [dispatch],
    );
    return (
        <FileDropZone
            title="Upload documents"
            hint="JPEG, PNG or PDF, up to 10 MB each. Choose or drop many files at once; they upload in the background while you keep working."
            acceptedTypes={ACCEPTED_TYPES}
            onFiles={onFiles}
        >
            <SelectField
                label="Kind of the next files"
                value={kind}
                onChange={(value) => {
                    if (isDocumentKind(value)) {
                        dispatch(batchKindChanged(value));
                    }
                }}
                options={KIND_OPTIONS}
            />
        </FileDropZone>
    );
}
