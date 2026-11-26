/* global fetch */
/**
 * Telling an advocate on the watch list of their cases (decisions.md 141) — only those the admin marked as agreed.
 * E-mail goes through Resend (secret RESEND_API_KEY; the sender is the variable or secret MAIL_FROM, an address on the
 * domain verified at Resend; replies go to MAIL_REPLY_TO if set). SMS has its place here but no gateway yet: it
 * answers "not set up" until SMS_URL and SMS_KEY are set and a gateway's own call is written in sendSms.
 */
export const MAIL_BATCH = 20;
export const mailReady = (env) => !!env.RESEND_API_KEY;
export const smsReady = (env) => !!(env.SMS_URL && env.SMS_KEY);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bnNum = (v) => String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
const bnDate = (day) => bnNum(day.split('-').reverse().join('-'));
const caseNo = (f) => `${f.type} ${f.no}${f.mark ? `(${f.mark})` : ''}/${f.year}`;

/** the message: the day, and each case with its court and judges */
export function mailFor(adv, rec) {
  const hits = rec.hits[adv.id] ?? [];
  const bench = (f) => rec.benches.find((b) => b.div === f.div && b.court === f.court && b.bench === f.bench);
  const subject = `সুপ্রীম কোর্টের কার্যতালিকা ${bnDate(rec.date)}: আপনার ${bnNum(hits.length)}টি মামলা`;
  const rows = hits.map((f) => {
    const b = bench(f);
    return `<tr><td style="padding:6px;border:1px solid #ccc">${esc(b?.name ?? f.court)}${f.div === 1 ? ' (আপিল বিভাগ)' : ''}<br><small>${esc(b?.judges?.join(', ') ?? '')}</small></td>
      <td style="padding:6px;border:1px solid #ccc;text-align:center">${esc(f.sl)}</td>
      <td style="padding:6px;border:1px solid #ccc"><b>${esc(caseNo(f))}</b><br><small>${esc(f.district)}</small></td>
      <td style="padding:6px;border:1px solid #ccc">${esc(f.first)} <i>vs</i> ${esc(f.second)}<br><small>${esc(f.heading)}</small></td>
      <td style="padding:6px;border:1px solid #ccc">${esc(f.result)}</td></tr>`;
  }).join('');
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.5">
    <p>${esc(adv.name)},</p>
    <p>${bnDate(rec.date)} তারিখের সুপ্রীম কোর্টের কার্যতালিকায় আপনার নামে ${bnNum(hits.length)}টি মামলা আছে:</p>
    <table style="border-collapse:collapse;font-size:14px"><tr><th style="padding:6px;border:1px solid #ccc">কোর্ট</th><th style="padding:6px;border:1px solid #ccc">ক্রমিক</th><th style="padding:6px;border:1px solid #ccc">মামলা</th><th style="padding:6px;border:1px solid #ccc">পক্ষ</th><th style="padding:6px;border:1px solid #ccc">ফলাফল</th></tr>${rows}</table>
    <p style="color:#666;font-size:13px">কার্যতালিকা সুপ্রীম কোর্টের সাইট থেকে নেওয়া; চূড়ান্ত তথ্যের জন্য সাইটের তালিকা দেখুন। আপনি রাজি হওয়ায় এই মেইল পাঠানো হলো; আর না চাইলে এই মেইলের উত্তরে জানান।</p></div>`;
  const text = `${adv.name},\n${bnDate(rec.date)} তারিখের সুপ্রীম কোর্টের কার্যতালিকায় আপনার ${bnNum(hits.length)}টি মামলা:\n`
    + hits.map((f) => `- ${bench(f)?.name ?? f.court}, ক্রমিক ${f.sl}: ${caseNo(f)} — ${f.first} vs ${f.second}${f.result ? ` (${f.result})` : ''}`).join('\n')
    + '\n\nআর না চাইলে এই মেইলের উত্তরে জানান।';
  return { subject, html, text };
}

export async function sendMail(env, to, { subject, html, text }, get = fetch) {
  if (!mailReady(env)) throw new Error('e-mail not set up: secret RESEND_API_KEY');
  const r = await get('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'ProNotes <notify@mahbuburrahman.bd>', to: [to], subject, html, text, ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}) }),
  });
  if (!r.ok) throw new Error('Resend ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return true;
}
/** SMS: the place for a gateway; nothing is sent until one is chosen and its call written here */
export async function sendSms(env /* , to, message */) {
  if (!smsReady(env)) throw new Error('SMS not set up: no gateway yet');
  throw new Error('SMS gateway call not written yet');
}

/**
 * After the evening's lists are read: e-mail each agreed advocate with cases whose new finds were not yet sent,
 * a batch at a time (Resend's free plan sends 100 a day). Returns how many were sent; the day's record keeps who got what.
 */
export async function mailRound(env, rec, advocates, get = fetch) {
  if (!mailReady(env)) return 0;
  rec.mailed ??= {};
  const due = advocates.filter((a) => a.notify && a.email && (rec.hits[a.id]?.length ?? 0) > (rec.mailed[a.id] ?? 0)).slice(0, MAIL_BATCH);
  let sent = 0;
  for (const a of due) {
    try { await sendMail(env, a.email, mailFor(a, rec), get); rec.mailed[a.id] = rec.hits[a.id].length; sent++; } catch { rec.mailFailed = (rec.mailFailed ?? 0) + 1; }
  }
  return sent;
}
export const mailDue = (rec, advocates) => advocates.some((a) => a.notify && a.email && (rec.hits?.[a.id]?.length ?? 0) > (rec.mailed?.[a.id] ?? 0));
