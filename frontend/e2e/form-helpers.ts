import { expect, type Locator, type Page } from '@playwright/test';
import { chooseCategory, chooseVendor, detailsForm } from './document-helpers';

// Steps on the forms of the document page that several specs share.

export function amountField(page: Page): Locator {
    return detailsForm(page).getByRole('textbox', { name: 'Total amount' });
}

/** Fills the required details: amount, currency, a fixed past date, the vendor, "Paliwo". */
export async function fillDetails(
    page: Page,
    amount: string,
    currency: string,
    vendor: string,
): Promise<void> {
    await amountField(page).fill(amount);
    await detailsForm(page).getByLabel('Currency').selectOption(currency);
    await detailsForm(page).getByLabel('Expense date').fill('2026-11-15');
    await chooseVendor(page, vendor);
    await chooseCategory(page, 'Paliwo', 'Paliwo — Transport (subcategory)');
}

export function extrasForm(page: Page): Locator {
    return page.getByRole('form', { name: 'More details' });
}

/** Opens the collapsed "More details" section with the keyboard. */
export async function openMoreDetails(page: Page): Promise<void> {
    const summary = page.getByText('More details (optional)');
    await expect(extrasForm(page)).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(extrasForm(page)).toBeVisible();
}
