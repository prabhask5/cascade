// IndexedDB as promises, and no more than that. A transaction is a function that is given the
// stores; it may await requests on them and nothing else, and the promise settles when the
// transaction has committed.
export function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openDatabase(
  name: string,
  version: number,
  upgrade: (db: IDBDatabase, from: number) => void,
  factory: IDBFactory = indexedDB,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    req.onupgradeneeded = (event) => upgrade(req.result, event.oldVersion);
    req.onsuccess = () => {
      // Another tab with a newer edition wants to upgrade: let go, so that it can.
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

export type Stores = Record<string, IDBObjectStore>;

/** Runs `work` in one transaction. Resolves, with what `work` returned, once it has committed. */
export function transact<T>(
  db: IDBDatabase,
  names: string[],
  mode: IDBTransactionMode,
  work: (stores: Stores) => Promise<T> | T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)]));
    let result: T;
    let failure: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(failure ?? tx.error);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("The transaction was aborted."));
    Promise.resolve()
      .then(() => work(stores))
      .then(
        (value) => {
          result = value;
          // Everything is asked for. Said so, it is finished also when the page is gone by then.
          if (mode === "readwrite")
            try {
              tx.commit();
            } catch {
              // Already over.
            }
        },
        (error: unknown) => {
          failure = error;
          try {
            tx.abort();
          } catch {
            // Already over.
          }
        },
      );
  });
}
