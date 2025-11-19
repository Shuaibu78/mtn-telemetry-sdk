import type { PersistenceAdapter, QueuedBatch } from './queue';

type AsyncStorageModule = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<string[]>;
  multiRemove(keys: string[]): Promise<void>;
};

const STORAGE_PREFIX = '@mtn-telemetry:batch:';

let asyncStorageModule: AsyncStorageModule | null = null;

try {
  asyncStorageModule = require('@react-native-async-storage/async-storage').default as AsyncStorageModule;
} catch {
}

export class AsyncStoragePersistenceAdapter implements PersistenceAdapter {
  async saveBatch(batch: QueuedBatch): Promise<void> {
    if (!asyncStorageModule) {
      throw new Error('AsyncStorage not available');
    }

    const key = `${STORAGE_PREFIX}${batch.id}`;
    await asyncStorageModule.setItem(key, JSON.stringify(batch));
  }

  async loadBatches(): Promise<QueuedBatch[]> {
    if (!asyncStorageModule) {
      return [];
    }

    const keys = await asyncStorageModule.getAllKeys();
    const batchKeys = keys.filter((key) => key.startsWith(STORAGE_PREFIX));

    const batches: QueuedBatch[] = [];
    for (const key of batchKeys) {
      try {
        const value = await asyncStorageModule.getItem(key);
        if (value) {
          batches.push(JSON.parse(value) as QueuedBatch);
        }
      } catch {
        await asyncStorageModule.removeItem(key).catch(() => {});
      }
    }

    return batches;
  }

  async deleteBatch(id: string): Promise<void> {
    if (!asyncStorageModule) {
      return;
    }

    const key = `${STORAGE_PREFIX}${id}`;
    await asyncStorageModule.removeItem(key);
  }
}

export class InMemoryPersistenceAdapter implements PersistenceAdapter {
  private storage = new Map<string, QueuedBatch>();

  async saveBatch(batch: QueuedBatch): Promise<void> {
    this.storage.set(batch.id, JSON.parse(JSON.stringify(batch)));
  }

  async loadBatches(): Promise<QueuedBatch[]> {
    return Array.from(this.storage.values());
  }

  async deleteBatch(id: string): Promise<void> {
    this.storage.delete(id);
  }
}
