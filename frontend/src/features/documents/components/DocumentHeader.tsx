import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { kindChangeRequested } from '@/features/documents/redux/actions';
import {
    sectionView,
    selectEditor,
    selectRequestedKind,
} from '@/features/documents/redux/selectors';
import {
    documentFileUrl as fileUrl,
    isDocumentKind,
    KIND_OPTIONS,
    type DocumentDto,
} from '@/features/documents/types';
import SelectField from '@/shared/ui/select-field/SelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';
import DocumentStatusBadge from './DocumentStatusBadge';
import SectionFeedback from './SectionFeedback';

interface DocumentHeaderProps {
    readonly document: DocumentDto;
}

/** The file: its name and status, its kind (changeable at once) and links to view or download it. */
export default function DocumentHeader({ document }: DocumentHeaderProps): ReactElement {
    const dispatch = useDispatch();
    const view = sectionView(useSelector(selectEditor), 'kind');
    // While a chosen kind is being saved the select shows it, not the stored one.
    const shownKind = useSelector(selectRequestedKind) ?? document.kind;
    return (
        <div className={cssClass(styles, 'form')}>
            <div className={cssClass(styles, 'header')}>
                <h2 className={cssClass(styles, 'sectionTitle')}>{document.fileName}</h2>
                <DocumentStatusBadge status={document.status} />
            </div>
            <div className={cssClass(styles, 'links')}>
                <a
                    className={cssClass(styles, 'link')}
                    href={fileUrl(document.id, 'inline')}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    View file (opens in a new tab)
                </a>
                <a
                    className={cssClass(styles, 'link')}
                    href={fileUrl(document.id, 'attachment')}
                    download
                >
                    Download file
                </a>
            </div>
            <SelectField
                label="Kind"
                value={shownKind}
                onChange={(value) => {
                    if (isDocumentKind(value) && value !== shownKind) {
                        dispatch(kindChangeRequested({ id: document.id, input: value }));
                    }
                }}
                options={KIND_OPTIONS}
                errorMessage={view.fieldErrors['kind'] ?? null}
            />
            <SectionFeedback view={view} savedText="Kind saved." />
        </div>
    );
}
