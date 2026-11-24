import type { SavedRecord, SavedStore } from "./types";

// Saved investigations (Requirement 5). The browser adapter keeps one object store, `saves`, in the IndexedDB
// database `hauntmap` (version 2). A record is stored under its own key, `recordKey`: the label and a fingerprint of
// the modules and their source hashes, so that two folders with the same name are two saves and the same investigation
// saved again replaces its earlier save. Version 1 kept one store, `investigations`, keyed by the label alone; the
// upgrade copies every record of it into `saves` and removes it. The memory adapter serves the tests and is never used by the app.

const DATABASE = "hauntmap";
const STORE = "saves";
const LEGACY_STORE = "investigations";
const VERSION = 2;

/** A 53 bit string hash (cyrb53), as hexadecimal text; it names a fingerprint, it protects nothing. */
function fingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** The key of a save: its label and a fingerprint of the module IDs and source hashes. The same investigation has the same key. */
export function recordKey(record: SavedRecord): string {
  const modules = (record.investigation.modules ?? []).map((m) => [m.id, m.sourceHash] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return `${record.label}#${fingerprint(JSON.stringify(modules))}`;
}

/** The UTF-8 byte length of the JSON text of the record (5.2). */
export function recordSize(record: SavedRecord): number {
  return new TextEncoder().encode(JSON.stringify(record)).length;
}

const newestFirst = (a: SavedRecord, b: SavedRecord): number => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0);

/** An error that carries only a name, the way a failed request reports it. */
function named(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

const nameOf = (error: unknown): string => {
  const name = (error as { name?: unknown } | null)?.name;
  return typeof name === "string" && name !== "" ? name : "Error";
};

export function createMemorySavedStore(): SavedStore {
  const records = new Map<string, SavedRecord>();
  return {
    list: async () => [...records.values()].map((record) => structuredClone(record)).sort(newestFirst),
    put: async (record) => {
      records.set(recordKey(record), structuredClone(record));
    },
    delete: async (key) => {
      records.delete(key);
    },
  };
}

/** Runs one request of a transaction and settles with its result, or with the error name. */
function request<T>(source: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    source.onsuccess = () => resolve(source.result);
    source.onerror = () => reject(named(nameOf(source.error)));
  });
}

export function createSavedStore(idb: IDBFactory | undefined): SavedStore | null {
  if (idb === undefined) return null;
  let opened: Promise<IDBDatabase> | null = null;

  const database = (): Promise<IDBDatabase> => {
    if (opened !== null) return opened;
    const attempt = new Promise<IDBDatabase>((resolve, reject) => {
      try {
        const open = idb.open(DATABASE, VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          const transaction = open.transaction;
          const saves = db.objectStoreNames.contains(STORE) ? transaction?.objectStore(STORE) : db.createObjectStore(STORE);
          if (saves === undefined || transaction === null || !db.objectStoreNames.contains(LEGACY_STORE)) return;
          // The copy runs inside the upgrade transaction: if it fails, nothing changes and the version 1 saves stay.
          const legacy = transaction.objectStore(LEGACY_STORE);
          const all = legacy.getAll() as IDBRequest<SavedRecord[]>;
          all.onsuccess = () => {
            for (const record of all.result) saves.put(record, recordKey(record));
            db.deleteObjectStore(LEGACY_STORE);
          };
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(named(nameOf(open.error)));
        open.onblocked = () => reject(named("BlockedError"));
      } catch (error) {
        reject(named(nameOf(error)));
      }
    });
    // A failed open is tried again by the next call.
    opened = attempt;
    attempt.catch(() => {
      if (opened === attempt) opened = null;
    });
    return attempt;
  };

  /** One transaction on the object store; resolves when it completes. */
  const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>): Promise<T> => {
    const db = await database();
    try {
      const transaction = db.transaction(STORE, mode);
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(named(nameOf(transaction.error)));
        transaction.onabort = () => reject(named(nameOf(transaction.error ?? { name: "AbortError" })));
      });
      const value = await work(transaction.objectStore(STORE));
      await done;
      return value;
    } catch (error) {
      throw named(nameOf(error));
    }
  };

  return {
    list: () => run("readonly", (store) => request(store.getAll() as IDBRequest<SavedRecord[]>)).then((all) => [...all].sort(newestFirst)),
    put: (record) => run("readwrite", (store) => request(store.put(record, recordKey(record)))).then(() => undefined),
    delete: (key) => run("readwrite", (store) => request(store.delete(key))).then(() => undefined),
  };
}
