/** Chats' ids, as the Worker makes them (abu-api/src/domain/chats.ts): what a chat is says where it is. */
export const groupChatId = (groupId: string) => `g:${groupId}`;
export const partChatId = (groupId: string, part: string) => `p:${groupId}:${part}`;
export const directChatId = (groupId: string, a: string, b: string) => (a < b ? `d:${groupId}:${a}:${b}` : `d:${groupId}:${b}:${a}`);
/** The group a chat belongs to. */
export const groupOfChat = (chatId: string) => chatId.split(':')[1] ?? '';
