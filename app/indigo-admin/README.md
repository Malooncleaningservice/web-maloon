# Indigo Admin for iPhone

The app the office uses to run the day: who is on each job, the week's schedule, quotes, and requests from the crew. It signs in to the same Indigo server as the website (`app/maloon-app`). The app for cleaning staff is separate.

## Run it

You need Node 22 or newer. For the iPhone simulator or your own phone, you also need a Mac with Xcode.

```sh
npm install
npm run ios                       # simulator
npx expo run:ios --device         # a phone plugged in to the Mac
```

The app uses the live Indigo server unless you name another one, so changes you make in it are real. To try it with made-up jobs, run the sample server in one terminal and the app in another, then sign in as `office@example.com` with the password `sample-pass`:

```sh
npm run sample-server
EXPO_PUBLIC_INDIGO_URL=http://localhost:4400 npm run ios
```

Before you commit, run `npm run typecheck` and `npm test`.

## How it works

- English and Spanish, following the phone's language. `src/lib/es.ts` holds the Spanish, keyed by the English, and a test fails if a new `tr()` string has none. To try it in a simulator, change the language in the simulator's Settings.
- `src/app` holds the screens. `src/lib/schedule.ts` holds the rules about days, times and who is free, and `src/lib/api.ts` every call to the server.
- Only admin logins can use the app. Signing in keeps the server's session cookie, which lasts 7 days.
- The assign sheet explains why someone can't take a job: their hours, or another job within 2 hours. The server checks the same rules and has the final say.
- Moving a job to a time that doesn't suit its crew is allowed, with a warning.
- A job can be finished once every task is done. The app warns about missing photos and prep items but doesn't stop you. A finished job can't be reopened.
- Alerts: finished jobs, name changes and W-9s waiting for you, and each change Ada saves. You aren't alerted about a job you finish yourself.
- Times show in the phone's time zone.

## Not in this version

- Writing new quotes, the price catalog, editing tasks and W-9 review, which stay on the website.
- Working without a signal.
