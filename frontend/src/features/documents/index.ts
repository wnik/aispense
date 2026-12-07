/** Public API of the documents module: the Documents list, one document's page and the store parts. */
export { default as DocumentDetail } from './components/DocumentDetail';
export { default as DocumentsView } from './components/DocumentsView';
export { documentsChanged } from './redux/actions';
export { default as documentsReducer } from './redux/reducer';
export { documentsSaga } from './redux/sagas';
export { documentPath, DOCUMENTS_PATH, isDocumentKind, KIND_OPTIONS } from './types';
export type { DocumentKind, DocumentsState } from './types';
