// 캡처 기록: 최근 캡처를 확장의 IndexedDB(확장 출처라 페이지는 읽을 수 없다)에 MAX_SHOTS 장까지 둔다.
// 목록은 작은 그림(meta 저장소)만 읽고, 원본(images 저장소)은 다시 복사·저장할 때 한 장만 읽는다.
// 브라우저를 껐다 켜도 남고, 사용자가 "기록 지우기"를 누르거나 확장을 지우면 사라진다.
import { overflowIds } from '../ink/capture';
import type { ShotInfo } from '../shared/messages';

const DB = 'inkline';
const META = 'shots';
const IMAGES = 'images';

interface MetaRecord {
  id?: number;
  at: number;
  width: number;
  height: number;
  thumb: Blob;
}

let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(META, { keyPath: 'id', autoIncrement: true });
      req.result.createObjectStore(IMAGES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  }));
}

/** 트랜잭션이 끝날 때까지. 요청은 콜백 안에서만 더 넣는다 (await 사이에 트랜잭션이 닫히지 않게) */
const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

/** 한 장 더하고, 넘치면 오래된 것부터 지운다 */
export async function addShot(png: Blob, thumb: Blob, width: number, height: number): Promise<void> {
  const tx = (await db()).transaction([META, IMAGES], 'readwrite');
  const meta = tx.objectStore(META);
  const images = tx.objectStore(IMAGES);
  const record: MetaRecord = { at: Date.now(), width, height, thumb };
  meta.add(record).onsuccess = (e) => {
    images.put(png, (e.target as IDBRequest<IDBValidKey>).result);
    meta.getAllKeys().onsuccess = (k) => {
      for (const id of overflowIds((k.target as IDBRequest<IDBValidKey[]>).result as number[])) {
        meta.delete(id);
        images.delete(id);
      }
    };
  };
  await finished(tx);
}

/** 최근 것부터 (작은 그림은 data URL 로) */
export async function listShots(toDataUrl: (b: Blob) => Promise<string>): Promise<ShotInfo[]> {
  const tx = (await db()).transaction(META, 'readonly');
  let records: MetaRecord[] = [];
  tx.objectStore(META).getAll().onsuccess = (e) => (records = (e.target as IDBRequest<MetaRecord[]>).result);
  await finished(tx);
  records.sort((a, b) => b.id! - a.id!);
  return Promise.all(records.map(async (r) => ({ id: r.id!, at: r.at, width: r.width, height: r.height, thumb: await toDataUrl(r.thumb) })));
}

/** 원본 한 장. 없으면(그 사이 밀려났거나 지웠으면) null */
export async function getShot(id: number): Promise<Blob | null> {
  const tx = (await db()).transaction(IMAGES, 'readonly');
  let png: Blob | null = null;
  tx.objectStore(IMAGES).get(id).onsuccess = (e) => (png = ((e.target as IDBRequest<Blob | undefined>).result ?? null));
  await finished(tx);
  return png;
}

export async function deleteShot(id: number): Promise<void> {
  const tx = (await db()).transaction([META, IMAGES], 'readwrite');
  tx.objectStore(META).delete(id);
  tx.objectStore(IMAGES).delete(id);
  await finished(tx);
}

export async function clearShots(): Promise<void> {
  const tx = (await db()).transaction([META, IMAGES], 'readwrite');
  tx.objectStore(META).clear();
  tx.objectStore(IMAGES).clear();
  await finished(tx);
}
