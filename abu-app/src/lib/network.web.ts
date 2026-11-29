/** A browser tells TanStack Query of its connection itself (online and offline events); see network.ts for phones. */
export const networkKind = () => 'unknown' as const;
export function followConnection(): void {}
