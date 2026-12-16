import { test, expect, type BrowserContext } from '@playwright/test';

const companyId = '00000000-0000-4000-8000-000000000001';
const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
    + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

async function mockWorkspace(context: BrowserContext, documentRequests: URL[]) {
    const invoices = [
        { id: 'invoice-ready', number: 'TEST-READY', supplier: 'Ready supplier', pdfReady: true },
        { id: 'invoice-pending', number: 'TEST-PENDING', supplier: 'Pending supplier', pdfReady: false },
    ].map((invoice, index) => ({ ...invoice, supplierCif: 'RO1234', messageId: String(900000 + index), issueDate: '2026-09-25',
        addedDate: '2026-09-27T14:35', dueDate: '2026-10-25', currency: 'RON', net: '100.00', tax: '0.00', total: '100.00',
        lines: [{ description: 'Invoice item', quantity: '1', amount: '100.00' }] }));
    // Routed on the context so the PDF tab opened by View is mocked as well.
    await context.route('**/api/**', route => {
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

test('View opens a received invoice PDF directly in a new tab for inline display', async ({ page, context }) => {
    const documentRequests: URL[] = [];
    await mockWorkspace(context, documentRequests);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const readyRow = page.locator('.invoice-row', { hasText: 'TEST-READY' });
    const pendingRow = page.locator('.invoice-row', { hasText: 'TEST-PENDING' });
    await expect(pendingRow.getByText('Preparing PDF')).toBeVisible();
    await expect(pendingRow.getByRole('link', { name: /View PDF/ })).toHaveCount(0);
    await expect(readyRow.getByRole('link', { name: 'PDF ↓' }))
        .toHaveAttribute('href', `/api/invoices/invoice-ready/pdf?companyId=${companyId}&download=1`);

    const view = readyRow.getByRole('link', { name: 'View PDF of invoice TEST-READY in a new tab' });
    await expect(view).toHaveText('View ↗');
    await expect(view).toHaveAttribute('target', '_blank');
    const pdfRequest = context.waitForEvent('request', request => new URL(request.url()).pathname === '/api/invoices/invoice-ready/pdf');
    const [tab] = await Promise.all([context.waitForEvent('page'), view.click()]);

    const requested = new URL((await pdfRequest).url());
    expect(requested.searchParams.get('companyId')).toBe(companyId);
    expect(requested.searchParams.has('download')).toBe(false);
    expect(tab).not.toBe(page);
    expect(context.pages()).toHaveLength(2);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#invoice-details')).toHaveCount(0);
    expect(documentRequests.map(url => `${url.pathname}${url.search}`))
        .toEqual([`/api/invoices/invoice-ready/pdf?companyId=${companyId}`]);
});
