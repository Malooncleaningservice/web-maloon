import { Linking, Platform } from 'react-native';

export function openDirections(address: string) {
  const q = encodeURIComponent(address);
  Linking.openURL(Platform.OS === 'ios' ? `https://maps.apple.com/?daddr=${q}` : `https://www.google.com/maps/dir/?api=1&destination=${q}`);
}

/** False when this device can't make calls, such as the simulator. */
export async function call(phone: string): Promise<boolean> {
  return Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).then(() => true, () => false);
}
