import type { ReactElement } from 'react';
import type { ItemInput } from '@/features/documents/types';
import type { EditableList } from '@/shared/lib/useEditableList';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';
import ItemFields from './ItemFields';

interface ItemsListProps {
    readonly items: EditableList<ItemInput>;
    readonly fieldErrors: Readonly<Record<string, string>>;
    readonly documentCategory: string;
}

const NEW_ITEM: ItemInput = {
    description: '',
    quantity: '1',
    unit: null,
    unitPrice: '',
    discount: '0',
    lineTotal: '',
    vatRate: null,
    categoryId: null,
};

/** The document's line items in order, with "Add item". */
export default function ItemsList({
    items,
    fieldErrors,
    documentCategory,
}: ItemsListProps): ReactElement {
    return (
        <>
            <div className={cssClass(styles, 'rows')}>
                {items.rows.map(({ key, value }, index) => (
                    <ItemFields
                        key={key}
                        item={value}
                        index={index}
                        count={items.rows.length}
                        fieldErrors={fieldErrors}
                        documentCategory={documentCategory}
                        onChange={(changed) => {
                            items.replace(index, changed);
                        }}
                        onMove={(step) => {
                            items.move(index, step);
                        }}
                        onRemove={() => {
                            items.remove(index);
                        }}
                    />
                ))}
            </div>
            <Button
                variant="secondary"
                onPress={() => {
                    items.add(NEW_ITEM);
                }}
            >
                Add item
            </Button>
        </>
    );
}
