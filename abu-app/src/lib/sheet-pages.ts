/**
 * On phones' own app the sheet opens in the phone's own viewer (sheets-cache.ts, openSheet): no pages drawn here.
 * The web's is sheet-pages.web.ts.
 */
export const showSheetsHere = false;

export interface SheetPicture {
  url: string;
  width: number;
  height: number;
}

export async function sheetPages(_songId: string, _onPage: (page: SheetPicture, index: number, count: number) => void, _stopped: () => boolean): Promise<number> {
  return 0;
}

export function release(_pages: SheetPicture[]): void {}
