import type { ReactElement } from 'react';
import { useParams } from 'react-router';
import NotFoundPage from '@/app/pages/NotFoundPage';
import { DocumentDetail } from '@/features/documents';
import Page from '@/shared/ui/page/Page';

/** One document: its file, kind, status and details, opened from the Documents page. */
export default function DocumentPage(): ReactElement {
    const { id } = useParams();
    if (id === undefined) {
        return <NotFoundPage />;
    }
    return (
        <Page title="Document">
            <DocumentDetail id={id} />
        </Page>
    );
}
