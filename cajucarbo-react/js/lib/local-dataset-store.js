const LOCAL_DATA_DB_NAME = "cajucarbo-local-data";
const LOCAL_DATA_DB_VERSION = 1;

function openLocalDataDB(){
  if(!window.indexedDB) return Promise.reject(new Error("Este navegador não disponibiliza IndexedDB."));
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(LOCAL_DATA_DB_NAME, LOCAL_DATA_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if(!db.objectStoreNames.contains("datasets")) db.createObjectStore("datasets", { keyPath: "id" });
      if(!db.objectStoreNames.contains("chunks")){
        const chunks = db.createObjectStore("chunks", { keyPath: "chunkKey" });
        chunks.createIndex("storageKey", "storageKey", { unique: false });
      }
      if(!db.objectStoreNames.contains("sources")) db.createObjectStore("sources", { keyPath: "storageKey" });
      if(!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Não foi possível abrir o armazenamento local."));
    request.onblocked = () => reject(new Error("O armazenamento local está bloqueado por outra aba. Feche outras abas do Cajucarbo e tente novamente."));
  });
}

function localDataRequest(request){
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Falha ao acessar o armazenamento local."));
  });
}

function localDataTransactionDone(transaction){
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("A operação de armazenamento local falhou."));
    transaction.onabort = () => reject(transaction.error || new Error("A operação de armazenamento local foi cancelada."));
  });
}

async function getAdminCredential(){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction("settings", "readonly");
    const record = await localDataRequest(transaction.objectStore("settings").get("admin-credential"));
    return record?.value || null;
  } finally {
    db.close();
  }
}

async function saveAdminCredential(credential){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction("settings", "readwrite");
    transaction.objectStore("settings").put({ key: "admin-credential", value: credential });
    await localDataTransactionDone(transaction);
  } finally {
    db.close();
  }
}

async function writeLocalDatasetChunk(storageKey, chunkIndex, rows){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction("chunks", "readwrite");
    transaction.objectStore("chunks").put({
      chunkKey: `${storageKey}:${String(chunkIndex).padStart(8, "0")}`,
      storageKey,
      chunkIndex,
      rows
    });
    await localDataTransactionDone(transaction);
  } finally {
    db.close();
  }
}

async function listLocalDatasets(){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction("datasets", "readonly");
    const records = await localDataRequest(transaction.objectStore("datasets").getAll());
    return records
      .filter(record => !window.CajuCarbo.isRemovedLocality(record))
      .sort((a, b) => String(a.localityName).localeCompare(String(b.localityName), "pt-BR"));
  } finally {
    db.close();
  }
}

async function loadLocalDataset(id){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction(["datasets", "chunks"], "readonly");
    const result = await new Promise((resolve, reject) => {
      const metadataRequest = transaction.objectStore("datasets").get(id);
      metadataRequest.onsuccess = () => {
        const metadata = metadataRequest.result;
        if(!metadata){
          reject(new Error("A localidade importada não foi encontrada no armazenamento deste navegador."));
          return;
        }
        const chunksRequest = transaction.objectStore("chunks").index("storageKey").getAll(metadata.storageKey);
        chunksRequest.onsuccess = () => resolve({ metadata, chunks: chunksRequest.result });
        chunksRequest.onerror = () => reject(chunksRequest.error || new Error("Não foi possível ler os registros importados."));
      };
      metadataRequest.onerror = () => reject(metadataRequest.error || new Error("Não foi possível ler os metadados da localidade."));
    });
    const { metadata, chunks } = result;
    chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
    const rows = [];
    chunks.forEach(chunk => chunk.rows.forEach(row => rows.push(row)));
    if(rows.length !== metadata.rowCount){
      throw new Error(`O armazenamento local está incompleto: esperados ${metadata.rowCount} registros, encontrados ${rows.length}.`);
    }
    return { metadata, rows };
  } finally {
    db.close();
  }
}

async function deleteLocalStorageKey(storageKey){
  const db = await openLocalDataDB();
  try{
    const transaction = db.transaction(["chunks", "sources"], "readwrite");
    const chunks = transaction.objectStore("chunks");
    const cursorRequest = chunks.index("storageKey").openCursor(IDBKeyRange.only(storageKey));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if(cursor){
        cursor.delete();
        cursor.continue();
      }
    };
    transaction.objectStore("sources").delete(storageKey);
    await localDataTransactionDone(transaction);
  } finally {
    db.close();
  }
}

async function publishLocalDataset(metadata, sourceFile){
  const db = await openLocalDataDB();
  let previous = null;
  let sourceFileIncluded = false;
  try{
    const save = async includeSource => {
      const transaction = db.transaction(includeSource ? ["datasets", "sources"] : ["datasets"], "readwrite");
      const datasets = transaction.objectStore("datasets");
      const oldRecordRequest = datasets.get(metadata.id);
      oldRecordRequest.onsuccess = () => { previous = oldRecordRequest.result || null; };
      datasets.put({ ...metadata, sourceFileIncluded: includeSource && Boolean(sourceFile) });
      if(includeSource && sourceFile){
        transaction.objectStore("sources").put({ storageKey: metadata.storageKey, file: sourceFile });
      }
      await localDataTransactionDone(transaction);
      sourceFileIncluded = includeSource && Boolean(sourceFile);
    };

    try{
      await save(Boolean(sourceFile));
    } catch(error){
      if(!sourceFile || !["QuotaExceededError", "DataCloneError", "NotSupportedError"].includes(error?.name)) throw error;
      await save(false);
    }
  } finally {
    db.close();
  }

  let cleanupWarning = "";
  if(previous?.storageKey && previous.storageKey !== metadata.storageKey){
    try{
      await deleteLocalStorageKey(previous.storageKey);
    } catch(error){
      cleanupWarning = `A nova versão foi publicada, mas a versão anterior não pôde ser removida: ${error.message}`;
    }
  }
  return { sourceFileIncluded, cleanupWarning };
}

async function deleteLocalDataset(id){
  const db = await openLocalDataDB();
  let metadata = null;
  try{
    const transaction = db.transaction("datasets", "readwrite");
    const store = transaction.objectStore("datasets");
    await new Promise((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => {
        metadata = request.result || null;
        if(metadata) store.delete(id);
        resolve();
      };
      request.onerror = () => reject(request.error || new Error("Não foi possível localizar a localidade importada."));
    });
    await localDataTransactionDone(transaction);
  } finally {
    db.close();
  }
  if(metadata?.storageKey) await deleteLocalStorageKey(metadata.storageKey);
  return Boolean(metadata);
}

async function estimateLocalStorage(){
  if(!navigator.storage || typeof navigator.storage.estimate !== "function") return null;
  return navigator.storage.estimate();
}

window.CajuCarbo = window.CajuCarbo || {};
Object.assign(window.CajuCarbo, {
  getAdminCredential,
  saveAdminCredential,
  writeLocalDatasetChunk,
  listLocalDatasets,
  loadLocalDataset,
  deleteLocalStorageKey,
  publishLocalDataset,
  deleteLocalDataset,
  estimateLocalStorage
});
