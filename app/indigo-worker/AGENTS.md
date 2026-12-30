# Indigo worker app

Expo (React Native, TypeScript) app for cleaning staff. It talks to the Indigo server in `app/maloon-app`.

- Expo changes every release. Check the docs for the major version of `expo` in `package.json` (https://docs.expo.dev/llms.txt) before using an API.
- Screens live in `src/app` (Expo Router). Everything else lives outside it.
- `ios/` and `android/` are generated. Configure native behavior in `app.json`.
- Install packages with `npx expo install <package>` so versions match the SDK.
- The admin app is separate. Do not share code between the two.
- This repository is public: sample data must be made up, and never commit tokens or passwords.
- Before finishing: `npm run typecheck` and `npm test`.
