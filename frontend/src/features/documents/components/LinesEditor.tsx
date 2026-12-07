import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { categoryRefLabel } from '@/features/categories';
import { linesSubmitted } from '@/features/documents/redux/actions';
import {
    sectionView,
    selectEditor,
    selectItemsDifference,
} from '@/features/documents/redux/selectors';
import type { DocumentDto, ItemDto, ItemInput } from '@/features/documents/types';
import { useEditableList } from '@/shared/lib/useEditableList';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';
import ItemsList from './ItemsList';
import SectionForm from './SectionForm';
import VatLinesList from './VatLinesList';

interface LinesEditorProps {
    readonly document: DocumentDto;
}

function toItemInput({ category, ...item }: ItemDto): ItemInput {
    const { description, quantity, unit, unitPrice, discount, lineTotal, vatRate } = item;
    const categoryId = category?.id ?? null;
    return { description, quantity, unit, unitPrice, discount, lineTotal, vatRate, categoryId };
}

/** "Total minus items: …", shown but never blocking. */
function differenceText(difference: string | null, currency: string | null): string | null {
    if (difference === null) {
        return null;
    }
    if (!/[1-9]/.test(difference)) {
        return 'The items add up to the total amount.';
    }
    return `Total minus items: ${difference} ${currency ?? ''}. Discounts or rounding can explain it; saving is still possible.`;
}

/** Line items and the VAT breakdown, edited locally and saved together (PUT …/lines). */
export default function LinesEditor({ document }: LinesEditorProps): ReactElement {
    const dispatch = useDispatch();
    const view = sectionView(useSelector(selectEditor), 'lines');
    const difference = differenceText(useSelector(selectItemsDifference), document.currency);
    const items = useEditableList(document.items.map(toItemInput));
    const vatLines = useEditableList(document.vatLines);
    const category = document.category === null ? 'none yet' : categoryRefLabel(document.category);
    const submit = (): void => {
        const input = { items: items.values(), vatLines: vatLines.values() };
        dispatch(linesSubmitted({ id: document.id, input }));
    };
    return (
        <SectionForm
            title="Items and VAT"
            view={view}
            saveLabel="Save items"
            savedText="Items saved."
            onSubmit={submit}
        >
            {difference === null ? null : <p className={cssClass(styles, 'note')}>{difference}</p>}
            <ItemsList items={items} fieldErrors={view.fieldErrors} documentCategory={category} />
            <VatLinesList vatLines={vatLines} fieldErrors={view.fieldErrors} />
        </SectionForm>
    );
}
