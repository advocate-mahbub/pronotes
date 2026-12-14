// decisions.md 233: many judgments at once — each PDF one judgment, read on the device, checked, then kept (made-up data only)
import { test, expect } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };

/** a made-up judgment as a PDF with a text layer: its lines, one page */
async function pdf(lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.TimesRoman);
  const p = doc.addPage([595, 842]);
  let y = 800;
  for (const l of lines) { if (l) p.drawText(l, { x: 50, y, size: 10, font: f }); y -= l ? 14 : 22; }
  return Buffer.from(await doc.save());
}
const body = Array.from({ length: 14 }, (_, i) => `${i + 1}. This made-up paragraph number ${i + 1} is here so that the text is long enough to read.`);

test('the owner adds two judgments at once: one new and unreported, one joining a kept judgment', async ({ page, context }) => {
  const kept: Record<string, unknown>[] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: null, counts: {} } });
    if (u.pathname === '/refs/own/same') {
      const b = r.request().postDataJSON();
      return r.fulfill({ headers: H, json: /DLR 90/.test(b.cite) ? { id: 4, cite: `${b.cite}; 9 XYZ 1`, title: 'Kept' } : { id: null, cite: b.cite, title: '' } });
    }
    if (u.pathname === '/refs/own' && r.request().method() === 'POST') {
      const b = r.request().postDataJSON();
      kept.push(b);
      return r.fulfill({ headers: H, json: /DLR 90/.test(b.cite) ? { id: 4, merged: true } : { id: 9 } });
    }
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await page.getByTestId('lb-shelf-UNREPORTED').click();
  await page.getByTestId('lb-bulk-open').click();
  const dlg = page.getByTestId('lb-bulk');
  await expect(dlg).toBeVisible();
  const a = await pdf(['IN THE SUPREME COURT OF BANGLADESH', 'HIGH COURT DIVISION', 'Civil Revision No. 7 of 2020', 'Abul Kashem', 'Petitioner', '-Versus-', 'Babul Mia and others', 'Opposite parties', 'Judgment on: 03.02.2021', '', ...body]);
  const b = await pdf(['== BD Law Reference ==', 'Appellate Division', '(Civil Jurisdiction)', 'Civil Appeal No. 3 of 1990', 'Karim Uddin ------ Appellant', 'Vs.', 'Rahim Uddin ------ Respondent', 'Judgement Date : May 12, 1993', '', ...body, 'End.', 'DLR 90 (AD) 12']);
  await dlg.locator('input[type=file]').setInputFiles([{ name: 'a.pdf', mimeType: 'application/pdf', buffer: a }, { name: 'b.pdf', mimeType: 'application/pdf', buffer: b }]);
  const rows = page.getByTestId('lb-bulk-row');
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('lb-bulk-state')).toContainText('২টি পড়া হলো', { timeout: 20000 });
  await expect(rows.nth(0)).toContainText('Abul Kashem Vs. Babul Mia and others');
  await expect(rows.nth(0).getByTestId('lb-bulk-cite')).toHaveValue(/^Unreported: Civil Revision No\. 7 of 2020, HCD, 03\.02\.2021$/);
  await expect(rows.nth(0).getByTestId('lb-bulk-status')).toContainText('Unreported');
  await expect(rows.nth(1).getByTestId('lb-bulk-cite')).toHaveValue('DLR 90 (AD) 12');
  await expect(rows.nth(1).getByTestId('lb-bulk-status')).toContainText('আগে আছে');
  // the citation is editable before keeping
  await rows.nth(0).getByTestId('lb-bulk-cite').fill('Unreported: Civil Revision No. 7 of 2020, HCD, 03.02.2021 (edited)');
  await rows.nth(0).getByTestId('lb-bulk-cite').blur();
  await page.getByTestId('lb-bulk-save').click();
  await expect(page.getByTestId('lb-bulk-state')).toContainText('২টি রাখা হলো');
  await expect(rows.nth(1).getByTestId('lb-bulk-status')).toContainText('যোগ হলো');
  expect(kept).toHaveLength(2);
  expect(kept[0].cite).toContain('(edited)');
  expect(kept[0].src).toBe('UNREPORTED');
  expect(kept[0].sum).toBeNull();
  expect(String(kept[1].text)).toContain('14. This made-up paragraph');
});
