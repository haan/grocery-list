import nacl from 'tweetnacl';
import util from 'tweetnacl-util';

export const PHOTO_EDGE = 1024;
export const PART_BYTES = 20 * 1024;
export const PHOTO_BYTES = 4 * PART_BYTES;

/** Independent of the item content and check clocks. Null digest is an explicit removal.
 * A digest with no data means the attachment is still being fetched. */
export interface ItemPhoto {
  itemId: string;
  updatedAt: number;
  digest: string | null;
  bytes: number;
  data?: string;
  // Local only. Refresh deposits well before the relay lookback window closes.
  depositedAt?: number;
}

export function photoWins(next: ItemPhoto, current?: ItemPhoto): boolean {
  if (!current || next.updatedAt !== current.updatedAt) return !current || next.updatedAt > current.updatedAt;
  if (next.digest !== current.digest) {
    return next.digest === null || (current.digest !== null && next.digest > current.digest);
  }
  return !current.data && !!next.data;
}

// Only accept the bounded, single-frame JPEG format emitted by the Android
// encoder. Check dimensions before giving untrusted data to a native decoder.
export function validJpeg(b: Uint8Array): boolean {
  if (b.length > PHOTO_BYTES || b[0] !== 255 || b[1] !== 216 ||
      b[b.length - 2] !== 255 || b[b.length - 1] !== 217) return false;
  let frame = false;
  for (let i = 2; i + 4 < b.length;) {
    if (b[i++] !== 255) return false;
    while (b[i] === 255) i++;
    const marker = b[i++];
    const len = b[i] * 256 + b[i + 1];
    if (len < 2 || i + len > b.length) return false;
    if (marker === 0xda) return frame;
    if (marker === 0xc0) {
      if (frame || len < 8) return false;
      const height = b[i + 3] * 256 + b[i + 4], width = b[i + 5] * 256 + b[i + 6];
      if (!width || !height || Math.max(width, height) > PHOTO_EDGE) return false;
      frame = true;
    } else if (marker !== 0xc4 && marker !== 0xdb && marker !== 0xdd && marker !== 0xe0 && marker !== 0xe2) {
      return false;
    }
    i += len;
  }
  return false;
}

export function photoDigest(bytes: Uint8Array): string {
  return util.encodeBase64(nacl.hash(bytes));
}

export function makePhoto(itemId: string, updatedAt: number, data: string | null): ItemPhoto {
  if (data === null) return { itemId, updatedAt, bytes: 0, digest: null };
  const bytes = util.decodeBase64(data);
  if (!validJpeg(bytes)) throw new Error('Invalid item photo');
  return { itemId, updatedAt, digest: photoDigest(bytes), bytes: bytes.length, data };
}

export function photoUri(data: string): string {
  return 'data:image/jpeg;base64,' + data;
}
