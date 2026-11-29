/**
 * Where phones' own app keeps messages waiting to be sent: the list in AsyncStorage, each recording or photo copied
 * into the app's documents (where the phone won't clear it), from the file the recorder or picker made.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

import type { PendingMessage } from './outbox';

const LIST = 'abu.chatOutbox';
const folder = () => {
  const dir = new Directory(Paths.document, 'chat-outbox');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const outboxStore = {
  load: async (): Promise<PendingMessage[]> => {
    try {
      return JSON.parse((await AsyncStorage.getItem(LIST)) ?? '[]') as PendingMessage[];
    } catch {
      return [];
    }
  },
  save: (list: PendingMessage[]): Promise<void> => AsyncStorage.setItem(LIST, JSON.stringify(list)),
  putFile: async (id: string, _blob: Blob, uri?: string): Promise<void> => {
    if (!uri) throw new Error('The recording or photo couldn’t be kept to send later.');
    await new File(uri).copy(new File(folder(), id));
  },
  getFile: async (id: string): Promise<Blob | null> => {
    const f = new File(folder(), id);
    return f.exists ? (await fetch(f.uri)).blob() : null;
  },
  removeFile: async (id: string): Promise<void> => {
    const f = new File(folder(), id);
    if (f.exists) f.delete();
  },
};
