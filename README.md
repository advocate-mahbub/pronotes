# ProNotes

iPad-এ, internet ছাড়াও চলে এমন বাংলা আইনি ড্রাফটিং অ্যাপ (PWA)। Bornona সহ ৫টা কিবোর্ড লেআউট, শব্দের পরামর্শ,
ভয়েস টাইপিং, বিজয় ⇄ ইউনিকোড, আর আদালতের ফরম্যাটে `.docx`।

> **অবস্থা (২০২৬-১২-০৮, সিদ্ধান্ত ২০৩ পর্যন্ত):** Word-এর মতো রিবন (ফাইল, হোম, ইনসার্ট, ডিজাইন, লেআউট, রিভিউ, মেইলিং, ভিউ;
> টেবিল আর ছবির আলাদা ট্যাব), Print Layout-এ পাতা ভাগ, লাইন নাম্বার, ওয়াটারমার্ক, ছবি, লিংক, কমেন্ট, বুকমার্ক ও
> ক্রস-রেফারেন্স; আদালতের ফরম্যাটে `.docx` (Word-এর কমেন্ট আর বুকমার্কসহ) আর অন্যান্য ফরম্যাট; ভয়েস আর AI (নাম
> লুকিয়ে); টাইটেল চার্ট, উত্তরাধিকার ও হিস্যা, আইনি অভিধান, আইনের বই (একই সার্চে সুপ্রিম কোর্ট অনলাইন বুলেটিনের
> রেফারেন্স, ধারায় সরাসরি যাওয়া, আইনের PDF), কেস ডায়েরি (কার্যতালিকা, টেন্ডার ও ভবন ধরে খোঁজা), লিগাল নিউজ পোর্টাল;
> কন্টাক্টস (তালিকা, গ্রুপ, অনেককে একসাথে); ডিভাইসে আর নিজের Google Drive-এ ব্যাকআপ।
>
> **কাজ ধরতে চাইলে (মানুষ বা অন্য কোনো AI):** আগে [`docs/HANDOVER.md`](docs/HANDOVER.md) — কী হয়েছে, কীভাবে কাজ হয়,
> পরের কাজ কী, কোথায় সাবধান। কোডের নকশা: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)। নিয়ম: [`AGENTS.md`](AGENTS.md)।
> সব সিদ্ধান্ত: [`docs/decisions.md`](docs/decisions.md)। রিবনের পরিকল্পনা: [`docs/ribbon-plan.md`](docs/ribbon-plan.md)।

## চালানো

Node.js 22 লাগবে।

```bash
npm install          # প্রথমবার
npm run dev          # http://localhost:5173 এ খুলবে
npm test             # unit test
npm run build        # dist/ ফোল্ডারে তৈরি
npm run test:e2e     # ব্রাউজার test (প্রথমবার: npx playwright install chromium webkit)
```

## GitHub ও সাইটে বসানো

- GitHub-এ repo বানিয়ে তোলা (এখন public, decision 46): [`docs/GITHUB.md`](docs/GITHUB.md)
- সাইটে বসানো (GitHub Pages → `notes.mahbuburrahman.bd`): [`docs/DEPLOY.md`](docs/DEPLOY.md)
- বসানোর পর iPad-এ পরীক্ষা: [`docs/ipad-checklist.md`](docs/ipad-checklist.md)
- প্রতিটা push-এ GitHub টাইপ, unit test ও build পরীক্ষা করে: `.github/workflows/ci.yml`
- `main`-এ push হলে test পাস করলে GitHub Pages-এ বসে: `.github/workflows/deploy.yml`
- নিরাপত্তা: production build-এর `index.html`-এ CSP `<meta>`; `public/_headers` শুধু Cloudflare/Netlify-তে কাজে লাগে


## ফোল্ডার

| ফোল্ডার | কী আছে |
|---|---|
| `src/app` | UI: রিবন, ফাইল ট্যাব, সেটিংস, কিবোর্ড, মেইলিং ও কন্টাক্টস, প্যানেল, সাইডবার |
| `src/editor` | Tiptap editor: অনুচ্ছেদ-ধরন, ফরম্যাট, টেবিল, ছবি, কমেন্ট, বুকমার্ক, Print Layout-এর পাতা ভাগ, লাইন নাম্বার, Bornona extension |
| `src/bornona-engine` | কিবোর্ড engine: লেআউট, স্বর-গঠন, রেফ, `.avrolayout` পড়া, য়/ড়/ঢ় normalisation। কোনো UI নির্ভরতা নেই। |
| `src/bijoy` | ইউনিকোড ⇄ বিজয় (SutonnyMJ), ইংরেজি না ভেঙে copy/paste |
| `src/suggest` | শব্দভান্ডার, পরামর্শ, শেখা |
| `src/voice`, `src/ai` | ভয়েস টাইপিং (v8-এর নিয়ম), Gemini/Live, AI সহকারী, নাম লুকানো |
| `src/docx-export` | আদালতের ফরম্যাটে .docx (কাগজ, মার্জিন, অনুচ্ছেদ-ধরন, তফসিল, পাতা নম্বর, ডিজাইন, কমেন্ট, বুকমার্ক) |
| `src/export` | .doc (RTF), .txt, .md, .html, .png, ফাইল সেভ/শেয়ার |
| `src/storage` | IndexedDB: ড্রাফট, ট্র্যাশ, ভার্সন, শব্দভান্ডার, নিজের লেআউট ও ফন্ট; ব্যাকআপ; Google Drive |
| `src/chart`, `src/inheritance`, `src/hissa` | টাইটেল চার্ট; উত্তরাধিকার আর হিস্যা ভাগ |
| `src/fonts`, `src/i18n`, `src/craft`, `src/convert`, `src/templates` | নিজের ফন্ট; অ্যাপের ভাষা (বাংলা লেখাই key, `en.ts`-এ ইংরেজি); ▦ অ্যাপস; Converter; টেমপ্লেট |
| `apps-site/` | `apps.mahbuburrahman.bd`-এর অ্যাপগুলো (উত্তরাধিকার, হিস্যা, আইনের বই ও SCOB রেফারেন্স, কেস ডায়েরি, লিগাল নিউজ, লেআউট জেনারেটর) |
| `worker/court` | Cloudflare Worker: কার্যতালিকা পড়া, আইনজীবীদের ডিরেক্টরি (অ্যাডমিন), লিগাল নিউজ, আইনের ধারা ও পুরো আইন (bdlaws) |
| `mobile/` | Android অ্যাপ (Capacitor) |
| `reference/` | বর্ণনা প্যাড v8, আচরণের মাপকাঠি। বদলাবেন না। |
| `tests/` | `unit` (Vitest), `e2e` (Playwright), `golden` (v8 থেকে রেকর্ড করা আচরণ) |
| `docs/` | সিদ্ধান্তের খাতা, হ্যান্ডওভার, নকশা, deploy ও অন্যান্য নির্দেশিকা |

## নিয়ম

- বাংলা লেখা সবসময় Unicode; য় ড় ঢ় এক অক্ষরে (U+09DF/09DC/09DD)। কোথাও `normalize('NFC')` চালাবেন না।
- সোর্স ফাইলে কোনো "Unicode normalise" টুল চালাবেন না: `src/bornona-engine/normalize.ts`-এর ভেতরে ইচ্ছাকৃতভাবে ভাঙা রূপ লেখা আছে।
- মক্কেলের আসল তথ্য repo-তে বা test-এ রাখবেন না।
- লাইসেন্স: `LICENSES/THIRD_PARTY.md` দেখুন। repo এখন public (decision 46); লেআউট ও শব্দ-তালিকার অনুমতি এখনো যাচাই হয়নি।

## লাইসেন্স

© ২০২৬ মাহবুবুর রহমান। সর্বস্বত্ব সংরক্ষিত। শর্ত: [`LICENSE`](LICENSE) (বাংলা পাঠ: `public/license.html`)। ভেতরের অন্যদের অংশের লাইসেন্স: [`LICENSES/THIRD_PARTY.md`](LICENSES/THIRD_PARTY.md)।
