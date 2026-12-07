import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    apiCompleteDocument,
    apiUpload,
    openDocument,
    pngFile,
    uniqueName,
} from './document-helpers';
import { expectNoWcagViolations, signIn } from './helpers';

// The optional data of a document: number, dates, payment method, place of purchase and buyer
// ("More details"), and the line items with the VAT breakdown ("Items and VAT").

function extrasForm(page: Page): Locator {
    return page.getByRole('form', { name: 'More details' });
}

function linesForm(page: Page): Locator {
    return page.getByRole('form', { name: 'Items and VAT' });
}

function item(page: Page, number: number): Locator {
    return linesForm(page).getByRole('group', { name: `Item ${String(number)}` });
}

async function openMoreDetails(page: Page): Promise<void> {
    const summary = page.getByText('More details (optional)');
    await expect(extrasForm(page)).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(extrasForm(page)).toBeVisible();
}

async function saveExtras(page: Page): Promise<void> {
    await extrasForm(page).getByRole('button', { name: 'Save more details' }).click();
    await expect(page.getByText('More details saved.')).toBeVisible();
}

async function saveLines(page: Page): Promise<void> {
    await linesForm(page).getByRole('button', { name: 'Save items' }).click();
    await expect(page.getByText('Items saved.')).toBeVisible();
}

async function addItem(page: Page, values: Readonly<Record<string, string>>): Promise<Locator> {
    await linesForm(page).getByRole('button', { name: 'Add item' }).click();
    const added = linesForm(page)
        .getByRole('group', { name: /^Item \d+$/ })
        .last();
    for (const [label, value] of Object.entries(values)) {
        await added.getByRole('textbox', { name: label, exact: true }).fill(value);
    }
    return added;
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
});

test('number, dates, payment, place and buyer save on a draft and show after reload', async ({
    page,
}) => {
    await openDocument(page, await apiUpload(page, pngFile(), 'invoice'));
    await openMoreDetails(page);
    await expectNoWcagViolations(page);
    const form = extrasForm(page);
    await form.getByLabel('Document number').fill('FV/2026/11/042');
    await form.getByLabel('Issue date').fill('2026-11-02');
    await form.getByLabel('Sale date').fill('2026-11-01');
    await form.getByLabel('Payment due date').fill('2026-11-16');
    await form.getByLabel('Payment method').selectOption({ label: 'Bank transfer' });
    const place = form.getByRole('group', { name: 'Place of purchase' });
    await place.getByLabel('Street').fill('ul. Marszałkowska 1');
    await place.getByLabel('Postal code').fill('00-001');
    await place.getByLabel('City').fill('Warszawa');
    await place.getByLabel('Country code (e.g. PL)').fill('PL');
    const buyer = form.getByRole('group', { name: 'Buyer (invoices)' });
    await buyer.getByLabel('Buyer name').fill('Jan Kowalski');
    await saveExtras(page);

    await page.reload();
    await openMoreDetails(page);
    await expect(form.getByLabel('Document number')).toHaveValue('FV/2026/11/042');
    await expect(form.getByLabel('Sale date')).toHaveValue('2026-11-01');
    await expect(form.getByLabel('Payment due date')).toHaveValue('2026-11-16');
    await expect(form.getByLabel('Payment method')).toHaveValue('transfer');
    await expect(place.getByLabel('City')).toHaveValue('Warszawa');
    await expect(buyer.getByLabel('Buyer name')).toHaveValue('Jan Kowalski');
});

test('a reversed billing period and a bad buyer NIP are field errors; a complete document saves extras', async ({
    page,
}) => {
    await openDocument(page, await apiCompleteDocument(page, pngFile(), uniqueName('PGE', 'pl')));
    await openMoreDetails(page);
    const form = extrasForm(page);
    await form.getByLabel('Billing period from').fill('2026-10-31');
    await form.getByLabel('Billing period to').fill('2026-10-01');
    await form
        .getByRole('group', { name: 'Buyer (invoices)' })
        .getByLabel('Buyer name')
        .fill('Firma');
    await form.getByLabel('Buyer tax ID').fill('1234567890');
    await form.getByRole('button', { name: 'Save more details' }).click();
    await expect(form.getByLabel('Buyer tax ID')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('[aria-invalid="true"]').first()).toBeFocused();
    await expect(
        form.getByLabel(/^Billing period (from|to)$/).and(form.locator('[aria-invalid="true"]')),
    ).not.toHaveCount(0);
    await expectNoWcagViolations(page);

    await form.getByLabel('Billing period from').fill('2026-10-01');
    await form.getByLabel('Billing period to').fill('2026-10-31');
    await form.getByLabel('Buyer tax ID').fill('');
    await form.getByLabel('Payment method').selectOption({ label: 'Card' });
    await saveExtras(page);
    await page.reload();
    await openMoreDetails(page);
    await expect(form.getByLabel('Billing period to')).toHaveValue('2026-10-31');
    await expect(form.getByLabel('Payment method')).toHaveValue('card');
});

test('items are added, edited, reordered by keyboard and removed; the default category shows', async ({
    page,
}) => {
    await openDocument(
        page,
        await apiCompleteDocument(page, pngFile(), uniqueName('Lidl', 'pl'), '30.00'),
    );
    await addItem(page, {
        Description: 'Chleb',
        Quantity: '1',
        'Unit price': '6.50',
        'Line total': '6.50',
    });
    const milk = await addItem(page, {
        Description: 'Mleko',
        Quantity: '2',
        'Unit price': '4.00',
        'Line total': '8.00',
    });
    await milk.getByLabel('Unit', { exact: true }).selectOption({ label: 'l' });
    await milk.getByLabel('VAT rate').selectOption({ label: '5 %' });
    await expect(
        item(page, 1).getByRole('button', { name: /Item category$/ }),
    ).toHaveAccessibleDescription(/Empty: the document's category \(Zakupy spożywcze — Jedzenie\)/);

    await linesForm(page).getByRole('button', { name: 'Move up item 2' }).focus();
    await page.keyboard.press('Enter');
    await expect(item(page, 1).getByLabel('Description')).toHaveValue('Mleko');
    await expect(item(page, 2).getByLabel('Description')).toHaveValue('Chleb');
    await expectNoWcagViolations(page);

    await addItem(page, {
        Description: 'Reklamówka',
        Quantity: '1',
        'Unit price': '0.50',
        'Line total': '0.50',
    });
    await linesForm(page).getByRole('button', { name: 'Remove item 3' }).click();
    await item(page, 2).getByLabel('Description').fill('Chleb żytni');
    await saveLines(page);

    await page.reload();
    await expect(linesForm(page).getByRole('group', { name: /^Item \d+$/ })).toHaveCount(2);
    await expect(item(page, 1).getByLabel('Description')).toHaveValue('Mleko');
    await expect(item(page, 1).getByLabel('Unit', { exact: true })).toHaveValue('l');
    await expect(item(page, 1).getByLabel('VAT rate')).toHaveValue('5');
    await expect(item(page, 1).getByLabel('Quantity')).toHaveValue('2');
    await expect(item(page, 2).getByLabel('Description')).toHaveValue('Chleb żytni');
    await expect(linesForm(page).getByText(/Total minus items: 15\.50 PLN/)).toBeVisible();
});

test('a discount or line total above the product is refused; a printed total that differs saves', async ({
    page,
}) => {
    await openDocument(
        page,
        await apiCompleteDocument(page, pngFile(), uniqueName('Rossmann', 'pl'), '20.00'),
    );
    const line = await addItem(page, {
        Description: 'Szampon',
        Quantity: '1',
        'Unit price': '10.00',
        Discount: '12.00',
        'Line total': '8.00',
    });
    const save = linesForm(page).getByRole('button', { name: 'Save items' });
    await save.click();
    await expect(line.getByLabel('Discount')).toHaveAttribute('aria-invalid', 'true');
    await expect(line.getByLabel('Discount')).toBeFocused();

    await line.getByLabel('Discount').fill('1.00');
    await line.getByLabel('Line total').fill('11.00');
    await save.click();
    await expect(line.getByLabel('Line total')).toHaveAttribute('aria-invalid', 'true');
    await expect(line.getByLabel('Line total')).toBeFocused();
    await expect(line.getByLabel('Discount')).not.toHaveAttribute('aria-invalid', 'true');

    await line.getByLabel('Line total').fill('8.99');
    await saveLines(page);
    await expect(linesForm(page).getByText(/Total minus items: 11\.01 PLN/)).toBeVisible();
});

test('VAT lines are added, edited and removed and persist after reload', async ({ page }) => {
    await openDocument(
        page,
        await apiCompleteDocument(page, pngFile(), uniqueName('Orange', 'pl'), '123.00'),
    );
    const form = linesForm(page);
    await form.getByRole('button', { name: 'Add VAT line' }).click();
    const first = form.getByRole('group', { name: 'VAT line 1' });
    await first.getByLabel('Rate').selectOption({ label: '23 %' });
    await first.getByLabel('Net').fill('100.00');
    await first.getByLabel('VAT', { exact: true }).fill('23.00');
    await first.getByLabel('Gross').fill('123.00');
    await form.getByRole('button', { name: 'Add VAT line' }).click();
    await form
        .getByRole('group', { name: 'VAT line 2' })
        .getByLabel('Rate')
        .selectOption({ label: '8 %' });
    await form.getByRole('button', { name: 'Remove VAT line 2' }).click();
    await saveLines(page);
    await expectNoWcagViolations(page);

    await page.reload();
    await expect(form.getByRole('group', { name: /^VAT line \d+$/ })).toHaveCount(1);
    await expect(first.getByLabel('Rate')).toHaveValue('23');
    await expect(first.getByLabel('Gross')).toHaveValue('123.00');
    await first.getByLabel('Gross').fill('123.01');
    await saveLines(page);
    await page.reload();
    await expect(first.getByLabel('Gross')).toHaveValue('123.01');
});
