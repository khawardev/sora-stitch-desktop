export type SavedArtwork = {
  id: string;
  title: string;
  width: number;
  colors: number;
  createdAt: string;
  blob: Blob;
  // Same-style patterns open at the inspiration piece's size with a fixed colour limit, so anti-aliased edges don't
  // add extra thread shades.
  mini?: boolean;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Browser image storage is unavailable. Download the PNG to keep it."));
    const request = indexedDB.open("sorastitch-artwork", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images", {keyPath:"id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Browser image storage could not be opened. Download the PNG to keep it."));
    request.onblocked = () => reject(new Error("Close other SoraStitch tabs and try again. Download the PNG to keep it."));
  });
}

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("images", mode);
    const request = operation(tx.objectStore("images"));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = () => { db.close(); reject(new Error("This browser could not save the image. Download the PNG before leaving this page.")); };
    tx.onerror = () => { /* The abort handler reports the transaction failure. */ };
  });
}
export async function saveBrowserArtwork(artwork: SavedArtwork): Promise<void> {
  await transaction("readwrite", store => store.put(artwork));
}
export async function getBrowserArtwork(id: string): Promise<SavedArtwork | undefined> {
  return transaction("readonly", store => store.get(id));
}
export async function listBrowserArtwork(): Promise<SavedArtwork[]> {
  const records = await transaction<SavedArtwork[]>("readonly", store => store.getAll());
  // The editor's working copies are not gallery artwork.
  return records.filter(record=>record.id!=="editor-source"&&!record.id.startsWith("listing-source-")).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteBrowserArtwork(id:string):Promise<void>{await transaction("readwrite",store=>store.delete(id));}
