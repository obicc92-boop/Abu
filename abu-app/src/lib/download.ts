/**
 * Downloads a file from SolfaScores' own API (the register as a spreadsheet) on phones' own app: fetched with the
 * session cookie (a browser opened instead wouldn't be signed in), then handed to the phone's share sheet to save it
 * to Files or Drive, or send it. The browser's version is download.web.ts.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import { authCookie } from '@/auth/client';

export function download(url: string): void {
  void (async () => {
    try {
      const dir = new Directory(Paths.cache, 'downloads');
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const cookie = await authCookie();
      const file = await File.downloadFileAsync(url, dir, { headers: cookie ? { Cookie: cookie } : {}, idempotent: true });
      await Sharing.shareAsync(file.uri, { mimeType: file.name.endsWith('.csv') ? 'text/csv' : undefined, dialogTitle: 'Save or send it' });
    } catch {
      Alert.alert('It didn’t download', 'Check your connection and try again.');
    }
  })();
}
