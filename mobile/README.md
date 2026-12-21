# FIST FIGHT CLUB — Android-приложение (Capacitor 9)

Приложение — это веб-версия игры (`index.html`, `lib/`, `assets/` из корня репозитория), упакованная в нативную оболочку Android.

## Что настроено в оболочке
- Только горизонтальная ориентация (`sensorLandscape`), экран не гаснет во время игры.
- Полноэкранный режим: системные панели скрыты, появляются по свайпу и прячутся снова.
- Картинка идёт под вырез камеры, а интерфейс его обходит: `MainActivity` передаёт отступы выреза
  в игру (`window.__nativeSA` → CSS-переменные `--sal/--sat/--sar/--sab`).
- Встроенная обработка отступов Capacitor (`SystemBars.insetsHandling`) отключена, чтобы не было двойных отступов.
- Проверка обновлений через сервер в приложении выключена: новые версии приходят через Google Play.

## Что нужно для сборки
- Node.js 24+ (требование Capacitor 9), JDK 21.
- Android SDK: `platforms;android-37.0`, `build-tools;37.0.0`, `platform-tools`; путь к SDK в `android/local.properties` (`sdk.dir=...`).

## Сборка
```bash
cd mobile
npm ci
npm run apk:debug    # → android/app/build/outputs/apk/debug/app-debug.apk (для установки на телефон)
npm run aab:release  # → AAB для Google Play (нужен ключ подписи, см. ниже)
```
`npm run sync` копирует свежую веб-версию в `www/` и в проект Android. Делай это перед каждой сборкой.

## Иконка и заставка
Исходники лежат в `resources/`. Перегенерировать: `npx @capacitor/assets generate --android --assetPath resources`.

## Перед публикацией в Google Play
1. Создать ключ загрузки (upload key). Хранить его вне репозитория.
2. Подключить подпись release в `android/app/build.gradle` через `keystore.properties` (файл в `.gitignore`).
3. Повышать `versionCode` и `versionName` в `android/app/build.gradle` с каждым выпуском.
