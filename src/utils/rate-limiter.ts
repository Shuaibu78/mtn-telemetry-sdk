import { diag } from '@opentelemetry/api';

export interface RateLimiterOptions {
  maxTokens: number;
  refillRate: number;
  refillIntervalMs?: number;
}

export class TokenBucketRateLimiter {
  private tokens: number;
  private readonly maxTokens: number;
  private readonly refillRate: number;
  private readonly refillIntervalMs: number;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private droppedCount = 0;

  constructor(options: RateLimiterOptions) {
    this.maxTokens = options.maxTokens;
    this.tokens = options.maxTokens;
    this.refillRate = options.refillRate;
    this.refillIntervalMs = options.refillIntervalMs ?? 1000;

    this.startRefill();
  }

  private startRefill(): void {
    this.intervalId = setInterval(() => {
      const tokensToAdd = (this.refillRate * this.refillIntervalMs) / 1000;
      this.tokens = Math.min(this.tokens + tokensToAdd, this.maxTokens);
    }, this.refillIntervalMs);
  }

  tryAcquire(tokens: number = 1): boolean {
    if (this.tokens >= tokens) {
      this.tokens -= tokens;
      return true;
    }

    this.droppedCount += 1;
    diag.debug(`Rate limit exceeded, dropped event (total dropped: ${this.droppedCount})`);
    return false;
  }

  getDroppedCount(): number {
    return this.droppedCount;
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export interface RateLimiterConfig {
  spans?: RateLimiterOptions;
  metrics?: RateLimiterOptions;
  events?: RateLimiterOptions;
}

export class TelemetryRateLimiter {
  private spanLimiter?: TokenBucketRateLimiter;
  private metricLimiter?: TokenBucketRateLimiter;
  private eventLimiter?: TokenBucketRateLimiter;

  constructor(config: RateLimiterConfig) {
    if (config.spans) {
      this.spanLimiter = new TokenBucketRateLimiter(config.spans);
    }
    if (config.metrics) {
      this.metricLimiter = new TokenBucketRateLimiter(config.metrics);
    }
    if (config.events) {
      this.eventLimiter = new TokenBucketRateLimiter(config.events);
    }
  }

  canRecordSpan(): boolean {
    return this.spanLimiter ? this.spanLimiter.tryAcquire() : true;
  }

  canRecordMetric(): boolean {
    return this.metricLimiter ? this.metricLimiter.tryAcquire() : true;
  }

  canRecordEvent(): boolean {
    return this.eventLimiter ? this.eventLimiter.tryAcquire() : true;
  }

  getMetrics() {
    return {
      spansDropped: this.spanLimiter?.getDroppedCount() ?? 0,
      metricsDropped: this.metricLimiter?.getDroppedCount() ?? 0,
      eventsDropped: this.eventLimiter?.getDroppedCount() ?? 0,
    };
  }

  stop(): void {
    this.spanLimiter?.stop();
    this.metricLimiter?.stop();
    this.eventLimiter?.stop();
  }
}
