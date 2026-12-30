# Indigo Admin app

Expo (React Native, TypeScript) app for the office. It talks to the Indigo server in `app/maloon-app`.

- Expo changes every release. Check the docs for the major version of `expo` in `package.json` (https://docs.expo.dev/llms.txt) before using an API.
- Screens live in `src/app` (Expo Router). Everything else lives outside it.
- `ios/` and `android/` are generated. Configure native behavior in `app.json`.
- Install packages with `npx expo install <package>` so versions match the SDK.
- The cleaning staff app is separate. Do not share code between the two.
- The server must never send this app W-9 details. Its routes use `app/maloon-app/src/lib/server/worker-fields.ts`.
- This repository is public: sample data must be made up, and never commit tokens or passwords.
- Before finishing: `npm run typecheck` and `npm test`.
