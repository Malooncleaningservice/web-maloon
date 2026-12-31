# Indigo for iPhone (cleaning staff)

The app cleaning staff use on the job. It shows their jobs, the checklist for each one, and takes the photos the office asks for. It signs in to the same Indigo server as the website (`app/maloon-app`). The admin app is separate.

## Run it

You need Node 22 or newer. For the iPhone simulator or your own phone, you also need a Mac with Xcode.

```sh
npm install
npm run ios                       # simulator
npx expo run:ios --device         # a phone plugged in to the Mac
```

The app uses the live Indigo server unless you name another one. To try it with made-up jobs, run the sample server in one terminal and the app in another:

```sh
npm run sample-server
EXPO_PUBLIC_INDIGO_URL=http://localhost:4300 npm run ios
```

Photos need the simulator to be at the sample job: `xcrun simctl location booted set 40,-75`.

Before you commit, run `npm run typecheck` and `npm test`.

## How it works

- English and Spanish, following the phone's language. `src/lib/es.ts` holds the Spanish, keyed by the English, and a test fails if a new `tr()` string has none. To try it in a simulator, change the language in the simulator's Settings.
- `src/app` holds the screens. `src/lib/jobs.ts` holds the rules about jobs, and `src/lib/api.ts` every call to the server.
- Signing in keeps the server's session cookie, which lasts 7 days. After that the app asks people to sign in again.
- First-time staff sign in with the `MLN-` code from the office, then choose an email and password.
- Photos only work within 150 meters of the job. The app checks first, and the server checks again.
- A job can be finished once every task, prep item and required photo is done, the same rule the server applies.
- Alerts: a new job, a new time, a cancelled job, a job that is back on, and being taken off a job. Jobs from earlier days don't cause any.

## Not in this version

- W-9 forms, which stay on the website.
- Working without a signal. Changes made offline are undone with a message.
