import type { ReactElement } from 'react';
import type { VatLineDto } from '@/features/documents/types';
import type { EditableList } from '@/shared/lib/useEditableList';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';
import VatLineFields from './VatLineFields';

interface VatLinesListProps {
    readonly vatLines: EditableList<VatLineDto>;
    readonly fieldErrors: Readonly<Record<string, string>>;
}

const NEW_VAT_LINE: VatLineDto = { rate: '23', net: '', vat: '', gross: '' };

/** The VAT breakdown per rate, with "Add VAT line". */
export default function VatLinesList({ vatLines, fieldErrors }: VatLinesListProps): ReactElement {
    return (
        <>
            <div className={cssClass(styles, 'rows')}>
                {vatLines.rows.map(({ key, value }, index) => (
                    <VatLineFields
                        key={key}
                        line={value}
                        index={index}
                        fieldErrors={fieldErrors}
                        onChange={(changed) => {
                            vatLines.replace(index, changed);
                        }}
                        onRemove={() => {
                            vatLines.remove(index);
                        }}
                    />
                ))}
            </div>
            <Button
                variant="secondary"
                onPress={() => {
                    vatLines.add(NEW_VAT_LINE);
                }}
            >
                Add VAT line
            </Button>
        </>
    );
}
