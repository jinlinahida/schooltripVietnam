const databaseName = 'vq:music'
const storeName = 'tracks'
const currentKey = 'current'

export interface StoredMusic {
  name: string
  file: Blob
}

function abortError() {
  return new DOMException('操作已取消', 'AbortError')
}

function openMusicDatabase(signal?: AbortSignal): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    let settled = false
    const request = indexedDB.open(databaseName, 1)
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      reject(error)
    }
    const abort = () => fail(abortError())
    signal?.addEventListener('abort', abort, { once: true })
    request.onupgradeneeded = () => {
      if (signal?.aborted) request.transaction?.abort()
      else request.result.createObjectStore(storeName)
    }
    request.onerror = () => fail(request.error)
    request.onblocked = () => fail(Error('音乐存储正被其他页面占用'))
    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      signal?.removeEventListener('abort', abort)
      resolve(request.result)
    }
  })
}

async function musicTransaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
  signal?: AbortSignal,
): Promise<T> {
  const db = await openMusicDatabase(signal)
  try {
    if (signal?.aborted) throw abortError()
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode)
      const request = action(transaction.objectStore(storeName))
      const abort = () => {
        try {
          transaction.abort()
        } catch {
          // The transaction may have already completed before its completion event fires.
        }
      }
      signal?.addEventListener('abort', abort, { once: true })
      const cleanup = () => signal?.removeEventListener('abort', abort)
      transaction.oncomplete = () => {
        cleanup()
        resolve(request.result)
      }
      transaction.onabort = () => {
        cleanup()
        reject(signal?.aborted ? abortError() : transaction.error)
      }
      transaction.onerror = () => {
        cleanup()
        reject(transaction.error)
      }
    })
  } finally {
    db.close()
  }
}

export function readMusic() {
  return musicTransaction<StoredMusic | undefined>('readonly', (store) => store.get(currentKey))
}

export function saveMusic(music: StoredMusic, signal?: AbortSignal) {
  return musicTransaction<IDBValidKey>('readwrite', (store) => store.put(music, currentKey), signal)
}

export function deleteMusic(signal?: AbortSignal) {
  return musicTransaction<undefined>('readwrite', (store) => store.delete(currentKey), signal)
}
