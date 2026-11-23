import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { parseBenches, parseList } from '../../worker/court/src/parse.js';

// decisions.md 127: the cause-list reader, on made-up pages shaped like supremecourt.gov.bd's
const BENCHES = `<tr><td><strong> <input type="hidden" value="Annex Building Court No. 18">
 <a href='?page=cause_list.php&menu=00&div_id=2&court_id=42&date1=24/11/2026&bench_id=10478'> Annex Building Court No. 18</a> </strong><br> <br> Total cases : 23 <br>
 </td> <td align="left" valign="top" class="font_e_14"> Justice A<br>&nbsp;&nbsp;And<br>Justice B<br><br> <strong><br></strong> <a target='_blank' href='x'>Printable View</a></td></tr>`;
const LIST = `<tr><td colspan=4 align='center' class='font_e_16'><b>Fixing a date of hearing</b></td></tr>
<tr><td align='center' valign="top" class='font_e_14'> 1 </td> <td align='center' valign="top" class='font_e_14'> First Appeal<br>136/2004 <br>Chuadanga<br> </td>
<td align='center' valign="top" class='font_e_14'> Rahim and others<br>[Adv : Mr. X]<br>vs<br>Government of Bangladesh<br>[Adv : .] </td>
<td align='center' valign="top" class='font_u_14'><table><tr class='font_e_14'><td width="4%"></td><td width="96%">Tomorrow fixed for hearing</td></tr></table></td></tr>
<tr><td colspan=4 align='center' class='font_e_16'><b>For Orders</b></td></tr>
<tr><td align='center' valign="top" class='font_e_14'> 2 </td> <td align='center' valign="top" class='font_e_14'> Civil Revision<br>4292(FM)/2017 <br> <br> </td>
<td align='center' valign="top" class='font_e_14'>Karim &amp; Co.<br>vs<br>Salam</td>
<td align='center' valign="top" class='font_e_14'>Mr. Y<br><br>Mrs. Z</td>
<td align='center' valign="top" class='font_u_14'><table><tr><td width="96%">Order on 25.11.2026.</td></tr></table></td></tr>`;

describe('cause list reader', () => {
  it('reads the benches of a day', () => {
    expect(parseBenches(BENCHES, 2)).toEqual([{ court: 42, bench: 10478, name: 'Annex Building Court No. 18', judges: ['Justice A', 'Justice B'], total: 23 }]);
  });
  it('reads the cases with heading, parties, advocates and result', () => {
    const rows = parseList(LIST);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sl: 1, type: 'First Appeal', no: 136, year: 2004, district: 'Chuadanga', first: 'Rahim and others', second: 'Government of Bangladesh', advocates: ['Mr. X'], result: 'Tomorrow fixed for hearing', heading: 'Fixing a date of hearing' });
    expect(rows[1]).toMatchObject({ sl: 2, type: 'Civil Revision', no: 4292, mark: 'FM', year: 2017, first: 'Karim & Co.', advocates: ['Mr. Y', 'Mrs. Z'], result: 'Order on 25.11.2026.', heading: 'For Orders' });
  });
});
