import { Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { FileTrigger } from 'react-aria-components';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './FileDropZone.module.scss';

interface FileDropZoneProps {
    readonly title: string;
    readonly hint: string;
    /** Media types and extensions the picker offers (the drop target takes anything). */
    readonly acceptedTypes: readonly string[];
    readonly onFiles: (files: File[]) => void;
    /** Controls shown above the picker, e.g. the kind of the next files. */
    readonly children?: ReactNode;
}

/**
 * Makes the element a pointer drop target for files. Dropping is a pointer convenience only:
 * the "Choose files" button is the keyboard and assistive-technology path to the same action.
 */
function useFileDrop(onFiles: (files: File[]) => void): {
    ref: React.RefObject<HTMLElement | null>;
    isDropTarget: boolean;
} {
    const ref = useRef<HTMLElement | null>(null);
    const [isDropTarget, setIsDropTarget] = useState(false);
    useEffect(() => {
        const element = ref.current;
        if (element === null) {
            return undefined;
        }
        const over = (event: DragEvent): void => {
            event.preventDefault();
            setIsDropTarget(true);
        };
        const leave = (): void => {
            setIsDropTarget(false);
        };
        const drop = (event: DragEvent): void => {
            event.preventDefault();
            setIsDropTarget(false);
            onFiles([...(event.dataTransfer?.files ?? [])]);
        };
        element.addEventListener('dragover', over);
        element.addEventListener('dragleave', leave);
        element.addEventListener('drop', drop);
        return () => {
            element.removeEventListener('dragover', over);
            element.removeEventListener('dragleave', leave);
            element.removeEventListener('drop', drop);
        };
    }, [onFiles]);
    return { ref, isDropTarget };
}

/**
 * A labelled region that takes many files at once: dropped on it, or chosen with the
 * keyboard-operable "Choose files" button (the native picker, multiple selection).
 */
export default function FileDropZone({
    title,
    hint,
    acceptedTypes,
    onFiles,
    children,
}: FileDropZoneProps): ReactElement {
    const headingId = useId();
    const { ref, isDropTarget } = useFileDrop(onFiles);
    return (
        <section
            ref={ref}
            aria-labelledby={headingId}
            className={cssClass(styles, 'root')}
            data-drop-target={isDropTarget}
        >
            <h2 id={headingId} className={cssClass(styles, 'title')}>
                {title}
            </h2>
            {children}
            <p className={cssClass(styles, 'hint')}>{hint}</p>
            <FileTrigger
                allowsMultiple
                acceptedFileTypes={[...acceptedTypes]}
                onSelect={(list) => {
                    onFiles(list === null ? [] : [...list]);
                }}
            >
                <Button icon={Upload}>Choose files</Button>
            </FileTrigger>
        </section>
    );
}
