/** Where a browser keeps messages waiting to be sent, and their recordings and photos: IndexedDB. */
import { del, get, set } from 'idb-keyval';

import type { PendingMessage } from './outbox';

const LIST = 'abu-chat-outbox';
const file = (id: string) => `abu-chat-outbox-file:${id}`;

export const outboxStore = {
  load: async (): Promise<PendingMessage[]> => (await get<PendingMessage[]>(LIST)) ?? [],
  save: (list: PendingMessage[]): Promise<void> => set(LIST, list),
  putFile: (id: string, blob: Blob): Promise<void> => set(file(id), blob),
  getFile: async (id: string): Promise<Blob | null> => (await get<Blob>(file(id))) ?? null,
  removeFile: (id: string): Promise<void> => del(file(id)),
};
