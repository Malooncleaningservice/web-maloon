import { File } from 'expo-file-system';

/** A photo on the phone, in the form that Expo's fetch accepts inside FormData. */
export async function filePart(uri: string): Promise<Blob> {
  return new File(uri) as unknown as Blob;
}
