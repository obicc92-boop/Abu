/**
 * A photo for a chat (owner's request, 29 November 2026): from the phone's gallery or camera, made at most 1600
 * pixels on its longer side as a JPEG (a few hundred kilobytes, for phones on little data), with its size for the
 * chat to lay it out before it loads. On phones without the web's canvas it goes as it is.
 */
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

const LONGEST = 1600;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export async function pickChatPhoto(): Promise<{ image: Blob; type: string; width?: number; height?: number; uri?: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/*'], copyToCacheDirectory: true });
  if (result.canceled) return null;
  const a = result.assets[0];
  const original = a.file ?? (await (await fetch(a.uri)).blob());
  if (Platform.OS === 'web') {
    try {
      const bitmap = await createImageBitmap(original, { imageOrientation: 'from-image' });
      const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
      const width = Math.round(bitmap.width * scale);
      const height = Math.round(bitmap.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext('2d');
      if (g) {
        g.imageSmoothingQuality = 'high';
        g.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const image = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.84));
        if (image) return { image, type: 'image/jpeg', width, height };
      }
    } catch {
      // A picture the browser can't open: sent as it is, if it's a type that will do.
    }
  }
  const type = (a.mimeType ?? original.type ?? '').toLowerCase();
  if (!TYPES.includes(type)) throw new Error('Choose a photo (JPEG, PNG or WebP).');
  if (original.size > 12 * 1024 * 1024) throw new Error('That photo is over 12 MB. Try a smaller one.');
  return { image: original, type, uri: Platform.OS === 'web' ? undefined : a.uri };
}
