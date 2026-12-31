import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { api } from './api';

// Links this app to its project on expo.dev, which delivers the alerts. Set in app.json.
const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;

/** The screens an alert may open. */
const SCREENS = /^\/(crew|quotes|job\/[\w-]+)?$/;

// Also show alerts that arrive while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Asks to send alerts, tells the server about this phone, and opens the right screen when one is tapped. */
export function useAlerts() {
  useEffect(() => {
    let done = false;
    let running = false;
    // Again whenever the app is reopened, in case there was no signal or alerts were just allowed in Settings.
    const signUp = async () => {
      if (done || running || !projectId) return;
      running = true;
      try {
        const { granted } = await Notifications.requestPermissionsAsync(); // iOS only asks once
        if (granted) {
          const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
          await api.addPhone(data);
          done = true;
        }
      } catch (e) {
        console.warn('Alerts are not set up on this phone:', e);
      }
      running = false;
    };
    void signUp();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && signUp());
    return () => sub.remove();
  }, []);

  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!tapped) return;
    Notifications.clearLastNotificationResponse(); // or it would open again at the next sign-in
    const open = tapped.notification.request.content.data?.open;
    if (typeof open === 'string' && SCREENS.test(open)) router.navigate(open as Href);
  }, [tapped]);
}

/** True when the person has said no to alerts, which only the iPhone's Settings can change. */
export function useAlertsOff(): boolean {
  const [off, setOff] = useState(false);
  const check = useCallback(() => {
    Notifications.getPermissionsAsync().then((p) => setOff(!!projectId && !p.granted && !p.canAskAgain), () => {});
  }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);
  return off;
}
