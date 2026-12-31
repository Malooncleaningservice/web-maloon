export async function filePart(uri: string): Promise<Blob> {
  const blob = await (await fetch(uri)).blob();
  return new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' });
}
