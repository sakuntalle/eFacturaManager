import { test, expect, type Page } from '@playwright/test';

const companyId = '00000000-0000-4000-8000-000000000001';
const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
    + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

async function mockWorkspace(page: Page, documentRequests: URL[]) {
    const invoices = [
        { id: 'invoice-ready', number: 'TEST-READY', supplier: 'Ready supplier', pdfReady: true },
        { id: 'invoice-pending', number: 'TEST-PENDING', supplier: 'Pending supplier', pdfReady: false },
    ].map((invoice, index) => ({ ...invoice, supplierCif: 'RO1234', messageId: String(900000 + index), issueDate: '2026-09-25',
        addedDate: '2026-09-27T14:35', dueDate: '2026-10-25', currency: 'RON', net: '100.00', tax: '0.00', total: '100.00',
        lines: [{ description: 'Invoice item', quantity: '1', amount: '100.00' }] }));
    await page.route('**/api/**', route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        if (/^\/api\/invoices\/[^/]+\/(pdf|zip)$/.test(path)) {
            documentRequests.push(url);
            return route.fulfill({ body: pdf, headers: { 'Content-Type': 'application/pdf',
                'Content-Disposition': `${url.searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="invoice.pdf"` } });
        }
        if (path === '/api/session') return route.fulfill({ json: { username: 'admin', mustChangePassword: false } });
        const company = { id: companyId, name: 'Test company', kind: 'company', cif: '12345678', emailTo: 'developer@example.test',
            emailEnabled: true, pollSeconds: 60, initialized: true, environment: 'prod', lastSync: null, syncError: null };
        const json = path === '/api/status' ? { mode: 'live', emailEnabled: true, emailTo: 'developer@example.test',
            company, companies: [company], connection: { state: 'connected', canConnect: false, connectedAt: null } }
            : path === '/api/invoices' ? { items: invoices, total: invoices.length, allTotal: invoices.length, page: 1, pageSize: 50 }
                : [];
        return route.fulfill({ json });
    });
}

test('the View button previews a received invoice PDF inline and returns focus when closed', async ({ page }, info) => {
    const documentRequests: URL[] = [];
    await mockWorkspace(page, documentRequests);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const readyRow = page.locator('.invoice-row', { hasText: 'TEST-READY' });
    const pendingRow = page.locator('.invoice-row', { hasText: 'TEST-PENDING' });
    await expect(pendingRow.getByText('Preparing PDF')).toBeVisible();
    await expect(pendingRow.getByRole('button', { name: /View PDF/ })).toHaveCount(0);
    await expect(readyRow.getByRole('link', { name: 'PDF ↓' }))
        .toHaveAttribute('href', `/api/invoices/invoice-ready/pdf?companyId=${companyId}&download=1`);

    const view = readyRow.getByRole('button', { name: 'View PDF of invoice TEST-READY' });
    await expect(view).toHaveText('View');
    const pdfRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/api/invoices/invoice-ready/pdf');
    await view.click();

    const dialog = page.getByRole('dialog', { name: 'Invoice TEST-READY' });
    await expect(dialog).toBeVisible();
    const previewUrl = `/api/invoices/invoice-ready/pdf?companyId=${companyId}`;
    await expect(dialog.locator('iframe')).toHaveAttribute('src', previewUrl);
    await expect(dialog.locator('iframe')).toHaveAttribute('title', 'Invoice TEST-READY');
    const requested = new URL((await pdfRequest).url());
    expect(requested.searchParams.get('companyId')).toBe(companyId);
    expect(requested.searchParams.has('download')).toBe(false);
    const newTab = dialog.getByRole('link', { name: 'Open PDF in a new tab ↗' });
    await expect(newTab).toHaveAttribute('href', previewUrl);
    await expect(newTab).toHaveAttribute('target', '_blank');
    await expect(page.locator('#invoice-details')).toHaveCount(0);
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeGreaterThan(900);
    await page.screenshot({ path: info.outputPath('pdf-preview-desktop.png') });

    await dialog.getByRole('button', { name: 'Close preview' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(view).toBeFocused();

    await view.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(view).toBeFocused();

    await view.click();
    await dialog.getByRole('button', { name: 'Close Invoice TEST-READY' }).click();
    await expect(dialog).toHaveCount(0);
    expect(documentRequests.every(url => url.pathname.endsWith('/pdf') && !url.searchParams.has('download'))).toBe(true);
});

test('the PDF preview fits a phone screen without horizontal scrolling', async ({ page }, info) => {
    await mockWorkspace(page, []);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('.invoice-row', { hasText: 'TEST-READY' }).getByRole('button', { name: 'View PDF of invoice TEST-READY' }).click();
    const dialog = page.getByRole('dialog', { name: 'Invoice TEST-READY' });
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const frame = (await dialog.locator('iframe').boundingBox())!;
    expect(frame.width).toBeGreaterThan(250);
    expect(frame.height).toBeGreaterThan(300);
    await expect(dialog.getByRole('button', { name: 'Close preview' })).toBeInViewport();
    await page.screenshot({ path: info.outputPath('pdf-preview-mobile.png') });
});
