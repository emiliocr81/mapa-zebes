// Compartido entre la página y el worker.
const tileKey = (id, L, x, y) => `${id}/${L}/${x}/${y}`;

function openDb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('mapa-zebes', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('tiles');
      r.result.createObjectStore('maps', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
function txDone(tx) {
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => {
      const e = new Error('IndexedDB: ' + (tx.error && tx.error.name));
      if (tx.error && tx.error.name === 'QuotaExceededError') e.userMessage = 'No hay espacio en el teléfono. Libera unos 100 MB y prueba otra vez.';
      no(e);
    };
  });
}
function reqDone(r) {
  return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
function putTiles(db, records) {
  const tx = db.transaction('tiles', 'readwrite'), s = tx.objectStore('tiles');
  for (const [k, v] of records) s.put(v, k);
  return txDone(tx);
}
function putMap(db, meta) {
  const tx = db.transaction('maps', 'readwrite');
  tx.objectStore('maps').put(meta);
  return txDone(tx);
}
function deleteMap(db, id) {
  const tx = db.transaction(['maps', 'tiles'], 'readwrite');
  tx.objectStore('maps').delete(id);
  tx.objectStore('tiles').delete(IDBKeyRange.bound(id + '/', id + '/\uffff'));
  return txDone(tx);
}
const listMaps = (db) => reqDone(db.transaction('maps').objectStore('maps').getAll());
const getTile = (db, key) => reqDone(db.transaction('tiles').objectStore('tiles').get(key));
