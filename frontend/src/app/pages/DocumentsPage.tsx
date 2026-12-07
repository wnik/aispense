import type { ReactElement } from 'react';
import { DocumentsView } from '@/features/documents';
import { UploadDropZone } from '@/features/uploads';
import Page from '@/shared/ui/page/Page';

/** The Documents page: the bulk upload area above the user's documents. */
export default function DocumentsPage(): ReactElement {
    return (
        <Page title="Documents">
            <DocumentsView uploadArea={<UploadDropZone />} />
        </Page>
    );
}
