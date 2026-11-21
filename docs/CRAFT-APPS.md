# ProNotes-এ Craft অ্যাপস (WordCraft, PhotoCraft, VectorCraft, PdfCraft, GridCraft, DeckCraft)

উপরের বারে **▦** চাপলে "অ্যাপস" খোলে। `notes.mahbuburrahman.bd/word` সরাসরি WordCraft খোলে।

## কীভাবে কাজ করে
- প্রতিটি অ্যাপ ArtCraft-এর অফিসিয়াল web build, **অপরিবর্তিত**। ঠিকানা: `apps.mahbuburrahman.bd/apps/<id>/<version>/` (decisions.md ১০৫; আগে ProNotes-এর নিজের ঠিকানায় ছিল)।
- ZIP কখনো git-এ commit হয় না। apps সাইটের build (`npm run build:apps`, pronotes-apps রিপোর workflow প্রতিদিন চালায়) GitHub release থেকে zip নামায়, `apps.json`-এর SHA-256 মিলায়, `dist-apps/apps/`-এ খোলে। ব্রাউজার-টেস্টে `--no-craft` দিয়ে এটা বাদ থাকে।
- ProNotes apps ঠিকানার `/craft/?app=<id>&host=<ProNotes-এর ঠিকানা>` পেজটা iframe-এ খোলে; সেই পেজ অ্যাপটাকে নিজের ঠিকানায় `?host=parent` দিয়ে চালায় আর দুই দিকের বার্তা (open, save, ready, dirty, কমান্ড) postMessage-এ পার করে দেয়। শুধু ProNotes-এর নিজের ঠিকানা থেকে আসা বার্তা মানে। বাংলা ফন্ট (fonts/manifest.txt) এই পেজই যোগ করে। Save/Save As/Export করলে ফাইল আসে ProNotes-এ, রাখা হয় আলাদা IndexedDB `pronotes-craft`-এ। ProNotes-এর মূল database (`pronotes`), ব্যাকআপ, editor, কিবোর্ড — কিছুই বদলায়নি।
- PhotoCraft 0.23.1, VectorCraft 0.24.1 আর PdfCraft 0.21.1-এ এখনো `?host=parent` নেই (`bridge: "none"`): ওখানে Save মানে সাধারণ ডাউনলোড।
- PhotoCraft 0.23.1-এর zip-এ `snippets/` ফোল্ডার ভুল জায়গায় আছে; `apps.json`-এর `"copy"` সেটাকে `app/snippets/`-এ কপি করে (কোনো ফাইল বদলায় না)। নতুন version-এ ঠিক হলে `"copy"` লাইন মুছে দিন।
- **খোলা অ্যাপ চলতেই থাকে।** ▦ বা "✎ ProNotes" চাপলে অ্যাপ শুধু লুকায়, বন্ধ হয় না; আবার ▦ চাপলে যেখানে ছিলেন সেখানেই ফেরেন। "← অ্যাপস" তালিকা দেখায়, ওপরে "চলছে: WordCraft — ফিরে যান · বন্ধ করুন"। একসাথে একটাই অ্যাপ চলে: অন্য অ্যাপ বাছলে আগেরটা বন্ধ হয় (সেভ না করা পরিবর্তন থাকলে জিজ্ঞেস করে)। "বন্ধ করুন" মেমরি খালি করে। পাতা reload করলে অ্যাপ আবার শুরু থেকে চলে।
- অ্যাপ খোলা থাকলে ProNotes-এর হেডার সরে যায়; থাকে শুধু একটা পাতলা সারি: ← অ্যাপস · অ্যাপের নাম · অবস্থার বিন্দু (সবুজ প্রস্তুত, হলুদ সেভ বাকি/ধীর, লাল সমস্যা) · ✎ ProNotes। নতুন ফাইল, ফাইল খোলা, সেভ — অ্যাপের নিজের মেনু থেকে; রাখা ফাইলের তালিকা অ্যাপস পাতায়।
- apps সাইটের service worker অ্যাপগুলো নিজের cache-এ রাখে না (৬০ MB-এর wasm); ব্রাউজারের নিজের cache কাজ করে।

## নতুন version / নতুন অ্যাপ
- `craft-update.yml` প্রতিদিন GitHub-এ খোঁজে, পেলে `src/craft/apps.json` বদলে **PR খোলে**। merge না করা পর্যন্ত live সাইটে কিছু বদলায় না।
- নতুন অ্যাপ আসে `"enabled": false` অবস্থায়। iPad-এ পরীক্ষা করে `true` করুন, `bridge` ঠিক করুন (`HOSTING.md`-এ `?host=parent` থাকলে `"parent"`)।
- একবারের সেটআপ: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests"।

## কম্পিউটারে চালানো
```
npm ci
npm run craft:fetch   # apps-site/public/apps/-এ অ্যাপ (git-ignored)
npm run dev           # আর আলাদা টার্মিনালে: npm run build:apps && npm run preview:apps (localhost:4174)
```

## সীমা
- আকার: ৬টি অ্যাপ মিলে ≈৩০৫ MB; GitHub Pages-এর সীমা ১ GB। VectorCraft-এর wasm একাই ≈৯৭.৫ MiB — ১০০ MiB পার হলে build থেমে যাবে, তখন ওটা বন্ধ (`enabled: false`) রাখতে হবে। `fetch-craft-apps.mjs` ৭০০ MB বা কোনো ফাইল ১০০ MiB পার হলে build থামায়।
- Cloudflare Pages-এ গেলে সমস্যা: সেখানে প্রতি ফাইল ২৫ MiB সীমা, অথচ WordCraft আর PdfCraft-এর wasm ≈৫৮ MiB।
- **বাংলা:** অ্যাপগুলোর ভেতরের ফন্টে বাংলা নেই। ডকুমেন্টে বাংলা লিখলে বাক্স (□) দেখায় — Bengali system font ছাড়া Chrome-এ পরীক্ষা করে নিশ্চিত হওয়া গেছে; iPad Safari-তেও একই হওয়ার কথা। ProNotes-এর ফন্ট (CSS/IndexedDB) অ্যাপের canvas engine পর্যন্ত পৌঁছায় না, ZIP-এ ফন্ট রাখলেও অ্যাপ পড়ে না। তাই আইনি খসড়ার মূল কাজ ProNotes editor-এই থাকবে।
- কিবোর্ড: `bridge.ts`-এ `insertText()` তৈরি আছে (অ্যাপের `text.insert`), কিন্তু ProNotes কিবোর্ডের সাথে এখনো যুক্ত করা হয়নি — বাংলা ফন্ট সমস্যা মেটার পর।

## বাংলা ফন্ট (PhotoCraft)
- PhotoCraft চালু হলে `fonts/manifest.txt` পড়ে; সেখানে লেখা ফন্ট তার Font মেনুতে আসে। `apps.json`-এ `"fonts": true` থাকলে deploy-এর সময় `craft-fonts/fonts/`-এর সব ফন্ট (এখন Noto Sans Bengali, OFL-1.1) অ্যাপের ফোল্ডারে কপি হয়; SHA-256 মিলিয়ে।
- ব্যবহার: Type টুল → Font মেনু → **Noto Sans Bengali** বাছুন, তারপর লিখুন। নিজে থেকে বদলায় না — Inter থাকলে বাংলা □□ হয়।
- পরীক্ষার ফল (Chrome, ১৬ নভেম্বর ২০২৬): ক্ষ, ষ্ণ, কার, ূ ঠিক আসে; কিন্তু **র-ফলা যুক্তাক্ষরের পরে ভাঙে** — "স্ত্রী" দেখায় স্ত্‌রী, "রাষ্ট্র" দেখায় রাষ্ট্‌র। এটা অ্যাপের shaping-এর সমস্যা (storytold/artcraft issue #1992), ফন্টের না। ছবিতে ছোট শিরোনাম চলবে; দীর্ঘ আইনি লেখা নয়।
- আরও ফন্ট: TTF/OTF আর তার লাইসেন্স `craft-fonts/fonts/<নাম>/`-এ রাখুন, `craft-fonts/fonts/manifest.txt`-এ এক লাইন যোগ করুন (`sha256sum` দিয়ে hash)। শুধু এমন ফন্ট দিন যার লাইসেন্স ওয়েবে বিতরণ করতে দেয় (যেমন OFL)। SutonnyMJ-এর মতো ANSI ফন্ট দেবেন না।
- WordCraft, VectorCraft এখনো বাইরের ফন্ট পড়ে না।

## ড্রাফট থেকে WordCraft-এ
- শেয়ার (⤴) মেনু → **WordCraft-এ খুলুন**: চলতি ড্রাফট ইউনিকোড .docx হয়ে WordCraft-এ খোলে। ProNotes-এর ড্রাফট যেমন ছিল তেমনই থাকে; WordCraft-এ Save করলে ফাইল "রাখা ফাইল"-এ জমা হয়।
- WordCraft চালু হলেই `craft-fonts`-এর Noto Sans Bengali তার `font.add` দিয়ে একবার যোগ হয়; WordCraft ফন্টটা এই ডিভাইসে রেখে দেয়। SutonnyOMJ-এর মতো যে ফন্ট নেই, তার জায়গায় এটা দেখায়।
- সীমা: WordCraft 0.18.1-এ র-ফলা ভাঙে (প্রতি → প্‌রতি)। তাই ওখানে পাতা সাজানো/দেখা চলবে, মূল লেখা ProNotes-এই।
