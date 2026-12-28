// Local-only persistence in IndexedDB. API keys are NEVER written here.
import type { Answers, RulePack } from '../engine/types';

const DB_NAME = 'readyfolder';
const DB_VERSION = 1;
const STATE = 'state';
const FILES = 'attachments';

export interface StoredAttachment {
  id: string;
  itemId: string;
  name: string;
  type: string;
  size: number;
  bytes: ArrayBuffer;
}

export interface StoredState {
  pack: RulePack;
  answers: Answers;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STATE)) db.createObjectStore(STATE);
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function loadState(): Promise<StoredState | undefined> {
  const db = await openDb();
  try {
    return (await tx<StoredState | undefined>(db, STATE, 'readonly', (s) => s.get('current'))) ?? undefined;
  } finally {
    db.close();
  }
}

export async function saveState(state: StoredState): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, STATE, 'readwrite', (s) => s.put(state, 'current'));
  } finally {
    db.close();
  }
}

export async function loadAttachments(): Promise<StoredAttachment[]> {
  const db = await openDb();
  try {
    return await tx<StoredAttachment[]>(db, FILES, 'readonly', (s) => s.getAll());
  } finally {
    db.close();
  }
}

export async function putAttachment(a: StoredAttachment): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, FILES, 'readwrite', (s) => s.put(a));
  } finally {
    db.close();
  }
}

export async function deleteAttachment(id: string): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, FILES, 'readwrite', (s) => s.delete(id));
  } finally {
    db.close();
  }
}

export async function wipeAll(): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, STATE, 'readwrite', (s) => s.clear());
    await tx(db, FILES, 'readwrite', (s) => s.clear());
  } finally {
    db.close();
  }
}

export function storageAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}
