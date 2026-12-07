import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    apiCreateVendor,
    apiUpload,
    categoryField,
    chooseCategory,
    chooseVendor,
    detailsForm,
    DOCUMENTS_API,
    openDocument,
    pngFile,
    searchIn,
    selectSearch,
    uniqueName,
} from './document-helpers';
import {
    countRequests,
    expectNoHorizontalScroll,
    expectNoWcagViolations,
    NARROW,
    signIn,
} from './helpers';

// The category picker on the document page: the two-level system taxonomy with Polish labels,
// filtering as the user types, the empty and error states, and adding an own category at
// either level that is selectable at once and used when the details are saved.

const CATEGORIES_API = '/api/categories';

/** The 18 top-level system categories by their display labels. */
const TOP_LEVEL_LABELS = [
    'Transport',
    'Mieszkanie',
    'Media',
    'Jedzenie',
    'Zdrowie',
    'Ubezpieczenia',
    'Podatki i opłaty',
    'Higiena i uroda',
    'Dzieci',
    'Zwierzęta',
    'Podróże',
    'Subskrypcje',
    'Zakupy',
    'Prezenty',
    'Odzież',
    'Rozrywka',
    'Edukacja',
    'Inne',
];

/** The category options (the empty state is not one of them). */
function categoryOptions(page: Page): Locator {
    return page.getByRole('option', { name: /\((main category|subcategory)\)$/ });
}

function categorySearch(page: Page): Locator {
    return selectSearch(page, 'Category');
}

/** Opens the whole list from the keyboard: focus the picker, then Enter. */
async function openPicker(page: Page): Promise<void> {
    await expect(page.getByText('Loading categories…')).toHaveCount(0);
    await categoryField(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(categorySearch(page)).toBeFocused();
}

async function addCategory(page: Page, name: string, parent: string): Promise<void> {
    await detailsForm(page).getByRole('button', { name: 'Add category' }).click();
    const group = page.getByRole('group', { name: 'New category' });
    await group.getByLabel('Category name').fill(name);
    await group.getByLabel('Parent category').selectOption({ label: parent });
    await group.getByRole('button', { name: 'Save category' }).click();
}

/** Completes the open draft with the category already chosen in the picker. */
async function saveWithChosenCategory(page: Page): Promise<void> {
    const vendor = uniqueName('Leroy', 'pl');
    await apiCreateVendor(page, vendor);
    await detailsForm(page).getByRole('textbox', { name: 'Total amount' }).fill('120.00');
    await detailsForm(page).getByLabel('Expense date').fill('2026-11-10');
    await chooseVendor(page, vendor);
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('Details saved.', { exact: true })).toBeVisible();
}

async function savedCategory(
    page: Page,
    id: string,
): Promise<{ name: string; parent: { name: string } | null }> {
    const response = await page.request.get(`${DOCUMENTS_API}/${id}`);
    expect(response.status()).toBe(200);
    const body = (await response.json()) as {
        category: { name: string; parent: { name: string } | null };
    };
    return body.category;
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
});

test('the picker lists both levels, names the level and filters as the user types', async ({
    page,
}) => {
    await openDocument(page, await apiUpload(page, pngFile()));
    await openPicker(page);
    const topLevel = page.getByRole('option', { name: / \(main category\)$/ });
    for (const label of TOP_LEVEL_LABELS) {
        await expect(
            page.getByRole('option', { name: `${label} (main category)`, exact: true }),
        ).toHaveCount(1);
    }
    expect(await topLevel.count()).toBeGreaterThanOrEqual(TOP_LEVEL_LABELS.length);
    // The accessible name starts with the visible text (WCAG 2.5.3 Label in Name).
    await expect(
        page.getByRole('option', { name: 'Paliwo — Transport (subcategory)', exact: true }),
    ).toHaveCount(1);

    // The list is loaded once per session and filtered in memory: typing sends no request.
    const categoryRequests = countRequests(page, 'GET', CATEGORIES_API);
    await categorySearch(page).pressSequentially('Pali');
    await expect(categoryOptions(page)).toHaveCount(1);
    await expect(categoryOptions(page)).toHaveAccessibleName('Paliwo — Transport (subcategory)');
    expect(categoryRequests()).toBe(0);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(categoryField(page)).toHaveText('Paliwo — Transport');
    await expect(categoryField(page)).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(categorySearch(page)).toBeFocused();
    await categorySearch(page).pressSequentially('zzz-no-such');
    await expect(page.getByText('No category matches.')).toBeVisible();
    await expect(categoryOptions(page)).toHaveCount(0);

    // The first Escape empties the search, the second closes the list and keeps the choice.
    await page.keyboard.press('Escape');
    await expect(categorySearch(page)).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(categoryField(page)).toBeFocused();
    await expect(categoryField(page)).toHaveText('Paliwo — Transport');
    await expectNoWcagViolations(page);
});

test('the open category list passes axe and keeps the rest of the page inert', async ({ page }) => {
    await openDocument(page, await apiUpload(page, pngFile()));
    await openPicker(page);
    await expectNoWcagViolations(page);
    // The page behind the list (navigation, the rest of the form) is inert while it is open.
    const behindIsInert = await page.evaluate(() =>
        ['nav a', 'main form button'].every((selector) => {
            const element = document.querySelector(selector);
            return element !== null && element.closest('[inert]') !== null;
        }),
    );
    expect(behindIsInert).toBe(true);

    await categorySearch(page).pressSequentially('Pali');
    await expect(categoryOptions(page)).toHaveCount(1);
    // The first match becomes the active option once the list is filtered.
    await expect(categorySearch(page)).toHaveAttribute(
        'aria-activedescendant',
        (await categoryOptions(page).getAttribute('id')) ?? '',
    );
    await expectNoWcagViolations(page);
    await categorySearch(page).pressSequentially('zzz');
    await expect(page.getByText('No category matches.')).toBeVisible();
    await expectNoWcagViolations(page);
});

test('a top-level category can be chosen and fits a 320px screen', async ({ page }) => {
    await page.setViewportSize(NARROW);
    const id = await apiUpload(page, pngFile());
    await openDocument(page, id);
    await searchIn(page, 'Category', 'Pali');
    await expect(categoryOptions(page)).toHaveCount(1);
    await expectNoHorizontalScroll(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await chooseCategory(page, 'Prezen', 'Prezenty (main category)');
    await expect(categoryField(page)).toHaveText('Prezenty');
    await expectNoHorizontalScroll(page);
    await saveWithChosenCategory(page);
    expect(await savedCategory(page, id)).toMatchObject({ name: 'gifts', parent: null });
});

test('a failed category load shows an error that can be retried', async ({ page }) => {
    await page.route(`**${CATEGORIES_API}`, (route) => route.abort('connectionfailed'));
    await openDocument(page, await apiUpload(page, pngFile()));
    const error = detailsForm(page)
        .getByRole('alert')
        .filter({ hasText: "We couldn't load the categories." });
    await expect(error).toBeVisible();
    await expectNoWcagViolations(page);
    // The list opens empty while the categories are missing, and passes axe.
    await openPicker(page);
    await expect(page.getByText('No category matches.')).toBeVisible();
    await expectNoWcagViolations(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);

    await page.unroute(`**${CATEGORIES_API}`);
    await detailsForm(page).getByRole('button', { name: 'Try again' }).click();
    await expect(error).toHaveCount(0);
    await openPicker(page);
    await expect(page.getByRole('option', { name: 'Transport (main category)' })).toBeVisible();
});

test('an own top-level category is selectable at once and used on save', async ({ page }) => {
    const id = await apiUpload(page, pngFile());
    await openDocument(page, id);
    const name = uniqueName('Hobby', 'own');
    await addCategory(page, name, 'None: top-level category');
    await expect(categoryField(page)).toHaveText(name);
    await expect(page.getByRole('group', { name: 'New category' })).toHaveCount(0);
    await saveWithChosenCategory(page);
    expect(await savedCategory(page, id)).toMatchObject({ name, parent: null });

    await page.reload();
    await expect(categoryField(page)).toHaveText(name);
    await searchIn(page, 'Category', name);
    await expect(page.getByRole('option', { name: `${name} (main category)` })).toBeVisible();
});

test('an own subcategory is selectable at once, a system name clash is a field error', async ({
    page,
}) => {
    const id = await apiUpload(page, pngFile());
    await openDocument(page, id);
    await addCategory(page, 'fuel', 'Transport');
    const group = page.getByRole('group', { name: 'New category' });
    const nameField = group.getByLabel('Category name');
    await expect(nameField).toHaveAttribute('aria-invalid', 'true');
    await expect(nameField).toBeFocused();
    await expect(group).toContainText('A system category with this name already exists here.');
    await expectNoWcagViolations(page);

    const name = uniqueName('Myjnia', 'own');
    await nameField.fill(name);
    await group.getByRole('button', { name: 'Save category' }).click();
    await expect(categoryField(page)).toHaveText(`${name} — Transport`);
    await saveWithChosenCategory(page);
    expect(await savedCategory(page, id)).toMatchObject({
        name,
        parent: { name: 'transport' },
    });
});
