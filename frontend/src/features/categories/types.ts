/** One category as `GET /api/categories` returns it: a top-level one has `parentId: null`. */
export interface CategoryDto {
    id: string;
    name: string;
    parentId: string | null;
    system: boolean;
}

/** A category as it appears inside a document or item representation. */
export interface CategoryRef {
    id: string;
    name: string;
    system: boolean;
    parent: { id: string; name: string } | null;
}

export interface CategoryListDto {
    items: CategoryDto[];
}

export interface NewCategory {
    name: string;
    parentId: string | null;
}

/** A top-level category with its subcategories, in display order. */
export interface CategoryNode {
    category: CategoryDto;
    children: CategoryDto[];
}

export type RequestStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export interface CategoriesState {
    ids: string[];
    byId: Record<string, CategoryDto>;
    status: RequestStatus;
    error: string | null;
    create: {
        status: RequestStatus;
        fieldErrors: Record<string, string>;
        error: string | null;
        /** The id of the category just created (or found), for the picker to select. */
        createdId: string | null;
    };
}

/** The part of the application state this module owns, under the key `categories`. */
export interface CategoriesRootState {
    categories: CategoriesState;
}

/**
 * Display labels of the 56 seeded system categories, keyed by their stable API name. Own
 * categories show the name the user gave them. The one owner of category display text.
 */
export const SYSTEM_CATEGORY_LABELS: Readonly<Record<string, string>> = {
    transport: 'Transport',
    fuel: 'Paliwo',
    'public transport': 'Komunikacja miejska',
    parking: 'Parking',
    taxi: 'Taxi',
    'car service': 'Serwis samochodu',
    housing: 'Mieszkanie',
    rent: 'Czynsz',
    mortgage: 'Kredyt hipoteczny',
    renovation: 'Remont',
    furnishing: 'Wyposażenie',
    utilities: 'Media',
    electricity: 'Prąd',
    gas: 'Gaz',
    water: 'Woda',
    internet: 'Internet',
    phone: 'Telefon',
    food: 'Jedzenie',
    groceries: 'Zakupy spożywcze',
    restaurants: 'Restauracje',
    health: 'Zdrowie',
    medicines: 'Leki',
    doctor: 'Lekarz',
    insurance: 'Ubezpieczenia',
    'car insurance': 'Ubezpieczenie samochodu',
    'home insurance': 'Ubezpieczenie domu',
    'health insurance': 'Ubezpieczenie zdrowotne',
    'life insurance': 'Ubezpieczenie na życie',
    'taxes and fees': 'Podatki i opłaty',
    taxes: 'Podatki',
    'bank fees': 'Opłaty bankowe',
    'official fees': 'Opłaty urzędowe',
    'personal care': 'Higiena i uroda',
    hygiene: 'Higiena',
    cosmetics: 'Kosmetyki',
    children: 'Dzieci',
    childcare: 'Opieka nad dziećmi',
    toys: 'Zabawki',
    'school supplies': 'Artykuły szkolne',
    pets: 'Zwierzęta',
    'pet food': 'Karma dla zwierząt',
    veterinary: 'Weterynarz',
    travel: 'Podróże',
    accommodation: 'Noclegi',
    tickets: 'Bilety',
    subscriptions: 'Subskrypcje',
    streaming: 'Streaming',
    software: 'Oprogramowanie',
    shopping: 'Zakupy',
    'household goods': 'Artykuły domowe',
    electronics: 'Elektronika',
    gifts: 'Prezenty',
    clothing: 'Odzież',
    entertainment: 'Rozrywka',
    education: 'Edukacja',
    other: 'Inne',
};

/** The display label of one category name: the Polish label of a system one, else the name. */
export function categoryLabel(name: string, system: boolean): string {
    return system ? (SYSTEM_CATEGORY_LABELS[name] ?? name) : name;
}

/**
 * "Paliwo — Transport" for a subcategory, "Transport" for a top-level one. A parent is always
 * top-level, and an own top-level name never repeats a system one, so the map decides its label.
 */
export function categoryRefLabel(category: CategoryRef): string {
    const own = categoryLabel(category.name, category.system);
    return category.parent === null ? own : `${own} — ${categoryLabel(category.parent.name, true)}`;
}
