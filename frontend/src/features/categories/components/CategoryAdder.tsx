import { Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import Button from '@/shared/ui/button/Button';
import AddCategoryForm from './AddCategoryForm';

interface CategoryAdderProps {
    readonly onAdded: (categoryId: string) => void;
}

/** The "Add category" button and, once pressed, the form that adds an own category. */
export default function CategoryAdder({ onAdded }: CategoryAdderProps): ReactElement {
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
                Add category
            </Button>
        );
    }
    return (
        <AddCategoryForm
            onAdded={(id) => {
                onAdded(id);
                setIsAdding(false);
            }}
            onCancel={() => {
                setIsAdding(false);
            }}
        />
    );
}
