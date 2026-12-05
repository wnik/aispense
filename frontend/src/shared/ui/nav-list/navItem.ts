import type { LucideIcon } from 'lucide-react';

/** One destination of the main navigation. */
export interface NavItem {
    readonly to: string;
    readonly label: string;
    readonly icon: LucideIcon;
}
