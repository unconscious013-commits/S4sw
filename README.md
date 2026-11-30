# CI0D

- `server/`  Node.js + PostgreSQL backend (deploy on Render/Railway; see server/README.md)
- everything else: Android Studio project (WebView app that opens your hosted server)

## Build the APK
1. Deploy `server/` online and copy its https:// address.
2. Open this folder in Android Studio (File > Open). Let Gradle sync.
3. Edit `app/src/main/res/values/strings.xml` -> set `server_url`.
4. Build > Build Bundle(s) / APK(s) > Build APK(s). Find it in `app/build/outputs/apk/debug/`.
   Emulator + local server: use http://10.0.2.2:3000 (debug builds only).
