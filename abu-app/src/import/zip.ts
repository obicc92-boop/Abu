/**
 * Reading a zip a piece at a time: a WhatsApp chat exported with its media, a Google Drive folder downloaded (Drive
 * zips a folder), a folder zipped on a computer (Many sheets at once, src/app/bring-in.tsx). Only the zip's list of
 * files is read first, from its end, and then each file wanted on its own, so a chat's export of hundreds of
 * megabytes (its videos and voice notes) never has to fit in a phone's memory at once. Stored and deflated files,
 * and zips over 4 GB (zip64); not encrypted ones.
 */
import { inflateSync } from 'fflate';

export interface ZipEntry {
  /** Its path in the zip ("WhatsApp Chat - Choir/00000012-Ave Maria.pdf"). */
  name: string;
  /** How big it is unpacked, in bytes. */
  size: number;
  compressedSize: number;
  /** 0 stored, 8 deflated. */
  method: number;
  /** Where its local header starts. */
  offset: number;
  encrypted: boolean;
}

const EOCD = 0x06054b50;
const EOCD64_LOCATOR = 0x07064b50;
const EOCD64 = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const FULL = 0xffffffff;

const bytes = async (blob: Blob, from: number, to: number) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u64 = (v: DataView, at: number) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;

/** Whether the file starts as a zip does ("PK\x03\x04"), or is an empty zip. */
export async function isZip(blob: Blob): Promise<boolean> {
  const head = await bytes(blob, 0, 4);
  return head.length === 4 && head[0] === 0x50 && head[1] === 0x4b && ((head[2] === 3 && head[3] === 4) || (head[2] === 5 && head[3] === 6));
}

/** The files in a zip (not its folders), as its list at the end says. Throws when it isn't a zip it can read. */
export async function zipEntries(blob: Blob): Promise<ZipEntry[]> {
  // The end record is in the last 22 bytes, after a comment of up to 65,535.
  const tailFrom = Math.max(0, blob.size - (22 + 65535));
  const tail = await bytes(blob, tailFrom, blob.size);
  const tv = view(tail);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('This isn’t a zip SolfaScores can open.');
  let count = tv.getUint16(end + 10, true);
  let listSize = tv.getUint32(end + 12, true);
  let listAt = tv.getUint32(end + 16, true);
  // Zip64: the real numbers are in another record, which a locator just before the end record points to.
  if ((listAt === FULL || listSize === FULL || count === 0xffff) && end >= 20 && tv.getUint32(end - 20, true) === EOCD64_LOCATOR) {
    const at = u64(tv, end - 20 + 8);
    const rec = view(await bytes(blob, at, at + 56));
    if (rec.getUint32(0, true) !== EOCD64) throw new Error('This isn’t a zip SolfaScores can open.');
    count = u64(rec, 32);
    listSize = u64(rec, 40);
    listAt = u64(rec, 48);
  }
  if (listAt + listSize > blob.size) throw new Error('This zip is cut short. Download or export it again.');
  const list = await bytes(blob, listAt, listAt + listSize);
  const lv = view(list);
  const names = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= list.length; n++) {
    if (lv.getUint32(p, true) !== CENTRAL) break;
    const flags = lv.getUint16(p + 8, true);
    const method = lv.getUint16(p + 10, true);
    let compressedSize = lv.getUint32(p + 20, true);
    let size = lv.getUint32(p + 24, true);
    const nameLength = lv.getUint16(p + 28, true);
    const extraLength = lv.getUint16(p + 30, true);
    const commentLength = lv.getUint16(p + 32, true);
    let offset = lv.getUint32(p + 42, true);
    const name = names.decode(list.subarray(p + 46, p + 46 + nameLength));
    // Zip64's sizes and offset, in that order, for those too big for their place.
    let e = p + 46 + nameLength;
    const extraEnd = e + extraLength;
    while (e + 4 <= extraEnd) {
      const id = lv.getUint16(e, true);
      const len = lv.getUint16(e + 2, true);
      if (id === 1) {
        let q = e + 4;
        if (size === FULL) {
          size = u64(lv, q);
          q += 8;
        }
        if (compressedSize === FULL) {
          compressedSize = u64(lv, q);
          q += 8;
        }
        if (offset === FULL) offset = u64(lv, q);
      }
      e += 4 + len;
    }
    if (!name.endsWith('/')) out.push({ name, size, compressedSize, method, offset, encrypted: (flags & 1) === 1 });
    p = extraEnd + commentLength;
  }
  return out;
}

/** One file from the zip, unpacked. Throws for one it can't (encrypted, or packed another way). */
export async function zipFile(blob: Blob, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted) throw new Error(`${entry.name} has a password.`);
  const head = view(await bytes(blob, entry.offset, entry.offset + 30));
  if (head.getUint32(0, true) !== LOCAL) throw new Error('This zip is damaged.');
  const from = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const packed = await bytes(blob, from, from + entry.compressedSize);
  if (entry.method === 0) return packed;
  if (entry.method === 8) return inflateSync(packed, { out: new Uint8Array(entry.size) });
  throw new Error(`${entry.name} is packed in a way SolfaScores can’t open.`);
}
