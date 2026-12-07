import { Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import type { VendorDto } from '@/features/vendors/types';
import Button from '@/shared/ui/button/Button';
import NewVendorForm from './NewVendorForm';

interface VendorAdderProps {
    /** The text typed in the vendor search, used as the new vendor's name. */
    readonly initialName: string;
    readonly onAdded: (vendor: VendorDto) => void;
}

/** The "New vendor" button and, once pressed, the form that records a vendor. */
export default function VendorAdder({ initialName, onAdded }: VendorAdderProps): ReactElement {
    const [isAdding, setIsAdding] = useState(false);
    if (!isAdding) {
        return (
            <Button
                variant="ghost"
                icon={Plus}
                onPress={() => {
                    setIsAdding(true);
                }}
            >
                New vendor
            </Button>
        );
    }
    return (
        <NewVendorForm
            initialName={initialName}
            onAdded={(vendor) => {
                onAdded(vendor);
                setIsAdding(false);
            }}
            onCancel={() => {
                setIsAdding(false);
            }}
        />
    );
}
