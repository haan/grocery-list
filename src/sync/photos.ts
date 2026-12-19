import util from 'tweetnacl-util';
import { PART_BYTES, PHOTO_BYTES, photoDigest, photoWins, validJpeg, type ItemPhoto } from '../data/photo';
import { useListsStore } from '../store/lists';
import { authorSeed, open, seal } from './crypto';
import { MAX_SKEW_MS } from './clock';

export interface PhotoTransport {
  watchPhotos(slots: string[], receive: (slot: string, ciphertext: string) => void): void;
  publishPhoto(slot: string, ciphertext: string, accepted: () => void): void;
}

const REFRESH_MS = 7 * 24 * 3600 * 1000;
const RETRY_MS = 60_000;
const PART_DELAY_MS = 250;

// Keep the cleartext relay tags opaque, including for low-entropy item IDs.
// Index entries are independently replaceable per item and author. Part slots
// depend on the digest as well, so delayed fragments cannot replace new ones.
function address(secret: string, itemId: string, digest?: string, part?: number) {
  return util.encodeBase64(authorSeed(secret, JSON.stringify(['photo-v1', itemId, digest, part])));
}

function parseIndex(msg: Record<string, unknown>, itemId: string): ItemPhoto | undefined {
  const { digest, updatedAt, bytes } = msg;
  if (msg._sync !== 'photo-v1' || msg.itemId !== itemId ||
      typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt < 1 ||
      typeof bytes !== 'number' || !Number.isInteger(bytes)) return;
  if (digest === null) {
    if (bytes !== 0) return;
  } else if (typeof digest !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(digest) ||
      bytes < 1 || bytes > PHOTO_BYTES) return;
  return { itemId, digest, bytes, updatedAt: Math.min(updatedAt, Date.now() + MAX_SKEW_MS) };
}

interface Download {
  photo: ItemPhoto;
  parts: Map<number, Uint8Array>;
}

interface Upload {
  photo: ItemPhoto;
  slots: string[];
  accepted: Set<number>;
  next: number;
  retryAt: number;
}

/** One instance per sharing identity. Only subscribe to visible items, then to
 * the missing bytes of the winning versions. A new REQ replays stored parts even
 * when the index arrived after the sender disconnected. */
export class PhotoSync {
  private indexes = new Map<string, string>();
  private downloads = new Map<string, Download>();
  private uploads = new Map<string, Upload>();
  private requests = new Map<string, { itemId: string; part?: number }>();
  private timer?: ReturnType<typeof setTimeout>;
  private sentTimer?: ReturnType<typeof setTimeout>;
  private requestTimer?: ReturnType<typeof setTimeout>;
  private online = false;
  private closed = false;

  constructor(private secret: string, private transport: PhotoTransport) {}

  private active() {
    const s = useListsStore.getState();
    return !this.closed && this.online && !s.pendingJoin && !s.transitioning &&
      s.lists[0]?.shareIdentity?.secret === this.secret;
  }

  connect(online: boolean) {
    if (this.online === online) return;
    this.online = online;
    if (online) this.retry();
  }

  retry() {
    if (!this.active()) return;
    for (const upload of this.uploads.values()) {
      upload.retryAt = 0;
      upload.next = 0;
    }
    this.update(true);
  }

  update(replay = false) {
    if (!this.active()) return;
    const state = useListsStore.getState();
    const live = new Set(state.lists[0].items.filter(i => i.deletedAt == null).map(i => i.id));
    const requested = new Map<string, { itemId: string; part?: number }>();
    for (const id of this.indexes.keys()) {
      if (!live.has(id)) {
        this.indexes.delete(id);
        this.downloads.delete(id);
        this.uploads.delete(id);
      }
    }
    for (const itemId of live) {
      const index = this.indexes.get(itemId) ?? address(this.secret, itemId);
      this.indexes.set(itemId, index);
      requested.set(index, { itemId });
      const photo = state.photos.get(itemId);
      if (this.downloads.get(itemId)?.photo !== photo) this.downloads.delete(itemId);
      if (this.uploads.get(itemId)?.photo !== photo) this.uploads.delete(itemId);
      if (!photo) continue;
      const count = Math.ceil(photo.bytes / PART_BYTES);
      if (photo.digest && !photo.data) {
        if (!this.downloads.has(itemId)) this.downloads.set(itemId, { photo, parts: new Map() });
        for (let part = 0; part < count; part++) {
          requested.set(address(this.secret, itemId, photo.digest, part), { itemId, part });
        }
      } else if (!this.uploads.has(itemId) && (!photo.depositedAt ||
          Date.now() - photo.depositedAt >= REFRESH_MS || photo.depositedAt > Date.now() + MAX_SKEW_MS)) {
        const slots = [index];
        for (let part = 0; part < count; part++) slots.push(address(this.secret, itemId, photo.digest!, part));
        this.uploads.set(itemId, { photo, slots, accepted: new Set(), next: 0, retryAt: 0 });
      }
    }
    if (replay || requested.size !== this.requests.size || [...requested.keys()].some(k => !this.requests.has(k))) {
      this.requests = requested;
      // Combine an initial burst of photo metadata into one subscription
      // change. Each new REQ otherwise replays every outstanding fragment.
      clearTimeout(this.requestTimer);
      const request = () => {
        if (this.active()) this.transport.watchPhotos([...this.requests.keys()], this.receive);
      };
      if (replay) request();
      else this.requestTimer = setTimeout(request, 150);
    }
    if (!this.timer && (this.downloads.size || state.photos.size)) this.timer = setTimeout(() => {
      this.timer = undefined;
      // Refresh active deposits, retry missing/rejected writes and re-request missing parts.
      this.update(this.downloads.size > 0);
    }, RETRY_MS);
    if (!this.sentTimer && this.uploads.size) this.scheduleSend();
  }

  private scheduleSend() {
    this.sentTimer = setTimeout(() => {
      this.sentTimer = undefined;
      if (this.sendOne() && !this.sentTimer) this.scheduleSend();
    }, PART_DELAY_MS);
  }

  // An immediate app switch can suspend timers. Bound the work to one
  // full-size attachment's worth of frames and resume on the next launch.
  flush() {
    for (let i = 0; i < 5; i++) if (!this.sendOne()) break;
  }

  private sendOne(): boolean {
    if (!this.active()) return false;
    for (const upload of this.uploads.values()) {
      const { photo, slots, accepted } = upload;
      if (Date.now() < upload.retryAt) continue;
      while (accepted.has(upload.next)) upload.next++;
      if (upload.next >= slots.length) {
        upload.next = 0;
        upload.retryAt = Date.now() + RETRY_MS;
        continue;
      }
      const next = upload.next++;
      const { itemId, updatedAt, bytes, digest } = photo;
      const part = next - 1;
      const msg = next === 0 ? { _sync: 'photo-v1', itemId, updatedAt, bytes, digest } : {
        _sync: 'photo-part-v1', itemId, digest, part,
        data: util.encodeBase64(util.decodeBase64(photo.data!).subarray(part * PART_BYTES, next * PART_BYTES)),
      };
      this.transport.publishPhoto(slots[next], seal(this.secret, JSON.stringify(msg)), () => {
        if (!this.active() || this.uploads.get(itemId) !== upload) return;
        accepted.add(next);
        if (accepted.size === slots.length) useListsStore.getState().photoDeposited(this.secret, photo);
      });
      return true;
    }
    return false;
  }

  private receive = (slot: string, ciphertext: string) => {
    const request = this.requests.get(slot);
    if (!this.active() || !request || ciphertext.length > 40_000) return;
    const { itemId, part } = request;
    const state = useListsStore.getState();
    const current = state.photos.get(itemId);
    let msg: Record<string, unknown>;
    try {
      const plain = open(this.secret, ciphertext);
      if (!plain) return;
      msg = JSON.parse(plain);
      if (!msg || typeof msg !== 'object') return;
    } catch { return; }
    if (part === undefined) {
      const photo = parseIndex(msg, itemId);
      if (!photo || !photoWins(photo, current)) return;
      if (current?.digest === photo.digest && current.bytes === photo.bytes) photo.data = current.data;
      state.receivePhoto(this.secret, photo);
      return;
    }
    const pending = this.downloads.get(itemId);
    if (!pending || pending.photo !== current || pending.parts.has(part) ||
        msg?._sync !== 'photo-part-v1' || msg.itemId !== itemId || msg.digest !== current.digest ||
        msg.part !== part || typeof msg.data !== 'string') return;
    let bytes;
    try { bytes = util.decodeBase64(msg.data); } catch { return; }
    if (bytes.length !== Math.min(PART_BYTES, current.bytes - part * PART_BYTES)) return;
    pending.parts.set(part, bytes);
    if (pending.parts.size < Math.ceil(current.bytes / PART_BYTES)) return;
    const all = new Uint8Array(current.bytes);
    pending.parts.forEach((value, i) => all.set(value, i * PART_BYTES));
    pending.parts.clear();
    if (photoDigest(all) !== current.digest || !validJpeg(all)) return;
    state.receivePhoto(this.secret, { ...current, data: util.encodeBase64(all) });
  };

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.sentTimer);
    clearTimeout(this.requestTimer);
    this.uploads.clear();
    this.downloads.clear();
    this.requests.clear();
  }
}
