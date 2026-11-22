# উত্তরাধিকার ও হিস্যা — Android app

The inheritance calculator and the hissya split from `apps-site/`, packed with Capacitor 8 (decisions.md 114).
It runs offline and asks for no permissions.

- **Build:** GitHub → Actions → **Android app** → Run workflow (enter the version, e.g. `1.0.0`). Download the artifact:
  the `.aab` goes to Google Play; the `.apk` installs straight on a phone.
- **Upload key:** only in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`). Never commit a `.jks`/`.keystore` (they are git-ignored). Without the secrets the workflow
  builds a debug APK only.
- **Locally** (needs Node, JDK 21 and the Android SDK): `npm ci && npm run sync`, then `cd android && ./gradlew assembleDebug`.
- **Store listing images:** `store/` (icon 512, feature graphic 1024×500, phone screenshots 1080×1920).
- **Privacy policy:** https://apps.mahbuburrahman.bd/privacy/ (`apps-site/privacy/`).
- The app id `bd.mahbuburrahman.uttoradhikar` can never change once it is on Google Play.
