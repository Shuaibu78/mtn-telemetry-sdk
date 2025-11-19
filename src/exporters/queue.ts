import { diag } from '@opentelemetry/api';

export interface QueueOptions {
  maxQueueSize?: number;
  retryAttempts?: number;
  retryBackoffBase?: number;
  retryBackoffMax?: number;
  persistenceAdapter?: PersistenceAdapter;
  networkAdapter?: NetworkAdapter;
}

export interface PersistenceAdapter {
  saveBatch(batch: QueuedBatch): Promise<void>;
  loadBatches(): Promise<QueuedBatch[]>;
  deleteBatch(id: string): Promise<void>;
}

export interface NetworkAdapter {
  isOnline(): boolean;
  addListener(listener: (online: boolean) => void): () => void;
}

export interface QueuedBatch {
  id: string;
  payload: unknown;
  attempts: number;
  timestamp: number;
}

export interface QueueMetrics {
  queueSize: number;
  droppedBatches: number;
  successfulExports: number;
  failedExports: number;
  lastExportTime: number | null;
}

export class ExportQueue {
  private queue: QueuedBatch[] = [];
  private readonly maxQueueSize: number;
  private readonly retryAttempts: number;
  private readonly retryBackoffBase: number;
  private readonly retryBackoffMax: number;
  private readonly persistenceAdapter?: PersistenceAdapter;
  private readonly networkAdapter?: NetworkAdapter;
  private processing = false;
  private networkListener?: () => void;
  private metrics: QueueMetrics = {
    queueSize: 0,
    droppedBatches: 0,
    successfulExports: 0,
    failedExports: 0,
    lastExportTime: null,
  };

  constructor(private sendFn: (payload: unknown) => Promise<void>, options: QueueOptions = {}) {
    this.maxQueueSize = options.maxQueueSize ?? 100;
    this.retryAttempts = options.retryAttempts ?? 3;
    this.retryBackoffBase = options.retryBackoffBase ?? 1000;
    this.retryBackoffMax = options.retryBackoffMax ?? 30000;
    this.persistenceAdapter = options.persistenceAdapter;
    this.networkAdapter = options.networkAdapter;

    this.restoreQueue();
    this.setupNetworkListener();
  }

  private async restoreQueue() {
    if (!this.persistenceAdapter) {
      return;
    }

    try {
      const batches = await this.persistenceAdapter.loadBatches();
      this.queue = batches.sort((a, b) => a.timestamp - b.timestamp);
      this.metrics.queueSize = this.queue.length;
      diag.debug(`Restored ${this.queue.length} batches from persistence`);
      this.processQueue();
    } catch (err) {
      diag.error('Failed to restore queue from persistence', err as Error);
    }
  }

  private setupNetworkListener() {
    if (!this.networkAdapter) {
      return;
    }

    this.networkListener = this.networkAdapter.addListener((online) => {
      if (online && this.queue.length > 0) {
        diag.debug('Network came online, processing queue');
        this.processQueue();
      }
    });
  }

  async enqueue(payload: unknown): Promise<void> {
    const batch: QueuedBatch = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      payload,
      attempts: 0,
      timestamp: Date.now(),
    };

    if (this.queue.length >= this.maxQueueSize) {
      // Drop oldest batch
      const dropped = this.queue.shift();
      if (dropped && this.persistenceAdapter) {
        await this.persistenceAdapter.deleteBatch(dropped.id).catch(() => {});
      }
      this.metrics.droppedBatches += 1;
      diag.warn(`Queue full, dropped oldest batch (id: ${dropped?.id})`);
    }

    this.queue.push(batch);
    this.metrics.queueSize = this.queue.length;

    if (this.persistenceAdapter) {
      await this.persistenceAdapter.saveBatch(batch).catch((err) => {
        diag.error('Failed to persist batch', err as Error);
      });
    }

    this.processQueue();
  }

  private async processQueue(): Promise<void> {
    if (this.processing) {
      return;
    }

    if (this.networkAdapter && !this.networkAdapter.isOnline()) {
      diag.debug('Network offline, pausing queue processing');
      return;
    }

    this.processing = true;

    while (this.queue.length > 0) {
      const batch = this.queue[0];

      if (batch.attempts >= this.retryAttempts) {
        // Max retries exceeded, drop batch
        this.queue.shift();
        this.metrics.queueSize = this.queue.length;
        this.metrics.failedExports += 1;

        if (this.persistenceAdapter) {
          await this.persistenceAdapter.deleteBatch(batch.id).catch(() => {});
        }

        diag.warn(`Max retries exceeded for batch ${batch.id}, dropping`);
        continue;
      }

      try {
        await this.sendFn(batch.payload);

        // Success - remove from queue
        this.queue.shift();
        this.metrics.queueSize = this.queue.length;
        this.metrics.successfulExports += 1;
        this.metrics.lastExportTime = Date.now();

        if (this.persistenceAdapter) {
          await this.persistenceAdapter.deleteBatch(batch.id).catch(() => {});
        }

        diag.debug(`Successfully exported batch ${batch.id}`);
      } catch (err) {
        // Failure - increment attempts and apply backoff
        batch.attempts += 1;

        const backoffMs = Math.min(
          this.retryBackoffBase * Math.pow(2, batch.attempts - 1) +
            Math.random() * this.retryBackoffBase,
          this.retryBackoffMax
        );

        diag.warn(
          `Failed to export batch ${batch.id} (attempt ${batch.attempts}/${this.retryAttempts}), retrying in ${backoffMs}ms`,
          err as Error
        );

        if (this.persistenceAdapter) {
          await this.persistenceAdapter.saveBatch(batch).catch(() => {});
        }

        // Wait before retrying
        await new Promise((resolve) => setTimeout(resolve, backoffMs));

        // Check network status again after backoff
        if (this.networkAdapter && !this.networkAdapter.isOnline()) {
          diag.debug('Network offline during retry, pausing');
          break;
        }
      }
    }

    this.processing = false;
  }

  getMetrics(): QueueMetrics {
    return { ...this.metrics };
  }

  async shutdown(): Promise<void> {
    this.networkListener?.();

    // Try to flush remaining items with immediate retries
    while (this.queue.length > 0 && this.queue[0].attempts < this.retryAttempts) {
      const batch = this.queue[0];
      try {
        await this.sendFn(batch.payload);
        this.queue.shift();
        this.metrics.queueSize = this.queue.length;
        this.metrics.successfulExports += 1;

        if (this.persistenceAdapter) {
          await this.persistenceAdapter.deleteBatch(batch.id).catch(() => {});
        }
      } catch {
        batch.attempts += 1;
        if (batch.attempts >= this.retryAttempts) {
          this.queue.shift();
          this.metrics.queueSize = this.queue.length;
        }
      }
    }
  }
}
