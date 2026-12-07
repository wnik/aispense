import { useEffect, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router';
import { detailOpened } from '@/features/documents/redux/actions';
import { selectDeletion, selectDetail } from '@/features/documents/redux/selectors';
import { DOCUMENTS_PATH } from '@/features/documents/types';
import Alert from '@/shared/ui/alert/Alert';
import LoadingStatus from '@/shared/ui/loading-status/LoadingStatus';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextLink from '@/shared/ui/text-link/TextLink';
import DeleteDocument from './DeleteDocument';
import DetailsForm from './DetailsForm';
import styles from './DocumentDetail.module.scss';
import DocumentHeader from './DocumentHeader';
import ExtrasForm from './ExtrasForm';
import LinesEditor from './LinesEditor';

interface DocumentDetailProps {
    readonly id: string;
}

/** One document: its file, the required details, the optional data, items and deletion. */
export default function DocumentDetail({ id }: DocumentDetailProps): ReactElement {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const detail = useSelector(selectDetail);
    const { deletedId } = useSelector(selectDeletion);
    useEffect(() => {
        dispatch(detailOpened(id));
    }, [dispatch, id]);
    // Once deleted the document is gone from the state; this page stays mounted and leaves.
    useEffect(() => {
        if (deletedId === id) {
            void navigate(DOCUMENTS_PATH);
        }
    }, [deletedId, id, navigate]);
    const { document } = detail;
    if (detail.status === 'failed') {
        const back = <TextLink to={DOCUMENTS_PATH}>Back to Documents</TextLink>;
        return <Alert message={detail.error ?? "We couldn't load this document."} action={back} />;
    }
    if (document?.id !== id) {
        return <LoadingStatus message="Loading the document…" />;
    }
    return (
        <div className={cssClass(styles, 'root')}>
            <TextLink to={DOCUMENTS_PATH}>Back to Documents</TextLink>
            <DocumentHeader document={document} />
            <DetailsForm key={`details-${document.id}`} document={document} />
            <ExtrasForm key={`extras-${document.id}`} document={document} />
            <LinesEditor key={`lines-${document.id}`} document={document} />
            <DeleteDocument fileName={document.fileName} />
        </div>
    );
}
