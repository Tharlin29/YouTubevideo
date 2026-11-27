import type { RecapTone, SavedAudioClip, VoiceGender, VoiceLanguage } from '../types';

const DB_NAME = 'momoreel_audio_room';
const DB_VERSION = 1;
const STORE_NAME = 'clips';

export interface SaveAudioClipInput {
  title: string;
  scriptText: string;
  voiceId: string;
  voiceLabel: string;
  voiceLanguage: VoiceLanguage;
  voiceGender: VoiceGender | 'custom';
  tone: RecapTone;
  durationSec: number;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  blob: Blob;
}

type StoredAudioRecord = Omit<SavedAudioClip, 'url'>;

let memoryFallback: StoredAudioRecord[] = [];

function openAudioRoomDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function hydrateRecord(record: StoredAudioRecord): SavedAudioClip {
  return {
    ...record,
    url: URL.createObjectURL(record.blob),
  };
}

export async function listSavedAudioClips(): Promise<SavedAudioClip[]> {
  const db = await openAudioRoomDb();
  if (!db) {
    return [...memoryFallback]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(hydrateRecord);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredAudioRecord[]) || [];
        records.sort((a, b) => b.createdAt - a.createdAt);
        resolve(records.map(hydrateRecord));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    } finally {
      db.close();
    }
  });
}

export async function saveAudioClipToRoom(input: SaveAudioClipInput): Promise<SavedAudioClip> {
  const record: StoredAudioRecord = {
    ...input,
    id: `audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };

  const db = await openAudioRoomDb();
  if (!db) {
    memoryFallback = [record, ...memoryFallback];
    return hydrateRecord(record);
  }

  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio clip.'));
    } catch (err) {
      reject(err);
    } finally {
      db.close();
    }
  });

  return hydrateRecord(record);
}

export async function renameAudioClipInRoom(id: string, nextTitle: string): Promise<void> {
  const trimmed = nextTitle.trim();
  if (!trimmed) return;

  const db = await openAudioRoomDb();
  if (!db) {
    memoryFallback = memoryFallback.map((r) => (r.id === id ? { ...r, title: trimmed } : r));
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredAudioRecord | undefined;
        if (existing) {
          store.put({ ...existing, title: trimmed });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

export async function deleteAudioClipFromRoom(id: string): Promise<void> {
  const db = await openAudioRoomDb();
  if (!db) {
    memoryFallback = memoryFallback.filter((r) => r.id !== id);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}
