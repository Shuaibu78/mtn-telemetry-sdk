import { metrics, trace, context as otelContext, type Context, SpanKind, type Link, type Attributes } from '@opentelemetry/api';
import { Resource } from '@opentelemetry/resources';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import {
  BasicTracerProvider,
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  type Sampler,
} from '@opentelemetry/sdk-trace-base';
import {
  MeterProvider,
  PeriodicExportingMetricReader,
  type MetricReader,
} from '@opentelemetry/sdk-metrics';
import type { OTelRNOptions } from './types';
import type { ProviderBundle } from './providers/types';
import { StackContextManager } from './context-manager/stack';
import {
  ReactNativeOTLPTraceExporter,
  ReactNativeOTLPMetricsExporter,
} from './exporters/otlp-http';
import { ReactNativeNetworkAdapter, AlwaysOnlineNetworkAdapter } from './exporters/network-adapter';
import { AsyncStoragePersistenceAdapter } from './exporters/persistence-adapter';
import { TelemetryRateLimiter } from './utils/rate-limiter';
import type { QueueOptions } from './exporters/queue';

const DEFAULT_TRACE_URL = 'http://localhost:4318/v1/traces';
const DEFAULT_METRIC_URL = 'http://localhost:4318/v1/metrics';

// Mutable sampler that allows runtime updates
class MutableRatioSampler implements Sampler {
  private sampler: TraceIdRatioBasedSampler;
  private ratio: number;

  constructor(initialRatio: number) {
    this.ratio = initialRatio;
    this.sampler = new TraceIdRatioBasedSampler(initialRatio);
  }

  shouldSample(...args: any[]) {
    return (this.sampler.shouldSample as any)(...args);
  }

  setRatio(ratio: number): void {
    if (ratio !== this.ratio) {
      this.ratio = ratio;
      this.sampler = new TraceIdRatioBasedSampler(ratio);
    }
  }

  getRatio(): number {
    return this.ratio;
  }

  toString(): string {
    return `MutableRatioSampler{${this.ratio}}`;
  }
}

// Detect if running in React Native
function isReactNative(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator as any).product === 'ReactNative'
  );
}


export function buildProviders(
  opts: OTelRNOptions & { resource: Resource }
): ProviderBundle {
  const otlp = opts.otlp ?? {};
  const useRNExporter = otlp.useReactNativeExporter ?? isReactNative();

  // Build queue options if enabled
  const queueOptions: QueueOptions | undefined =
    otlp.maxQueueSize || otlp.enablePersistence || otlp.networkAdapter
      ? {
          maxQueueSize: otlp.maxQueueSize,
          retryAttempts: otlp.retryAttempts,
          retryBackoffBase: otlp.retryBackoffBase,
          retryBackoffMax: otlp.retryBackoffMax,
          persistenceAdapter:
            otlp.enablePersistence && !otlp.persistenceAdapter
              ? new AsyncStoragePersistenceAdapter()
              : otlp.persistenceAdapter,
          networkAdapter:
            otlp.networkAdapter ??
            (isReactNative()
              ? new ReactNativeNetworkAdapter()
              : new AlwaysOnlineNetworkAdapter()),
        }
      : undefined;

  // Create trace exporter
  const traceExporter = useRNExporter
    ? new ReactNativeOTLPTraceExporter({
        url: otlp.tracesUrl ?? DEFAULT_TRACE_URL,
        headers: otlp.headers,
        timeoutMillis: otlp.timeoutMillis,
        queueOptions,
        attributeSanitizer: opts.attributeSanitizer,
      })
    : new OTLPTraceExporter({
        url: otlp.tracesUrl ?? DEFAULT_TRACE_URL,
        headers: otlp.headers,
      });

  // Create mutable sampler for dynamic updates
  const mutableSampler = new MutableRatioSampler(opts.samplingRatio ?? 1);

  const tracerProvider = new BasicTracerProvider({
    resource: opts.resource,
    sampler: new ParentBasedSampler({
      root: mutableSampler,
    }),
    spanProcessors: [new BatchSpanProcessor(traceExporter)],
  });

  const metricReaders: MetricReader[] = [];
  let metricExporter: ReactNativeOTLPMetricsExporter | OTLPMetricExporter | undefined;

  if (otlp.metricsUrl) {
    metricExporter = useRNExporter
      ? new ReactNativeOTLPMetricsExporter({
          url: otlp.metricsUrl ?? DEFAULT_METRIC_URL,
          headers: otlp.headers,
          timeoutMillis: otlp.timeoutMillis,
          queueOptions,
          attributeSanitizer: opts.attributeSanitizer,
        })
      : new OTLPMetricExporter({
          url: otlp.metricsUrl ?? DEFAULT_METRIC_URL,
          headers: otlp.headers,
        });

    metricReaders.push(
      new PeriodicExportingMetricReader({
        exporter: metricExporter,
        exportIntervalMillis: 60_000,
        exportTimeoutMillis: 15_000,
      })
    );
  }

  const meterProvider = new MeterProvider({
    resource: opts.resource,
    readers: metricReaders,
  });

  metrics.setGlobalMeterProvider(meterProvider);

  // Setup rate limiting if configured
  let rateLimiter: TelemetryRateLimiter | undefined;
  if (opts.rateLimiter) {
    rateLimiter = new TelemetryRateLimiter(opts.rateLimiter);
  }

  // Setup diagnostics if enabled
  let diagnosticsMeter: MeterProvider | undefined;
  if (opts.enableDiagnostics) {
    diagnosticsMeter = new MeterProvider({ resource: opts.resource });
    const diagMeter = diagnosticsMeter.getMeter('mtn-sdk-diagnostics');

    // Create diagnostic metrics
    const queueSizeGauge = diagMeter.createObservableGauge('mtn.sdk.queue.size', {
      description: 'Current export queue size',
    });
    const droppedBatchesCounter = diagMeter.createObservableCounter(
      'mtn.sdk.queue.dropped_batches',
      {
        description: 'Total number of dropped batches',
      }
    );
    const samplingRatioGauge = diagMeter.createObservableGauge('mtn.sdk.sampling.ratio', {
      description: 'Current sampling ratio',
    });

    queueSizeGauge.addCallback((result) => {
      if (traceExporter && 'getQueueMetrics' in traceExporter) {
        const metrics = (traceExporter as ReactNativeOTLPTraceExporter).getQueueMetrics();
        if (metrics) {
          result.observe(metrics.queueSize);
        }
      }
    });

    droppedBatchesCounter.addCallback((result) => {
      if (traceExporter && 'getQueueMetrics' in traceExporter) {
        const metrics = (traceExporter as ReactNativeOTLPTraceExporter).getQueueMetrics();
        if (metrics) {
          result.observe(metrics.droppedBatches);
        }
      }
    });

    samplingRatioGauge.addCallback((result) => {
      result.observe(mutableSampler.getRatio());
    });
  }

  let contextManager: StackContextManager | undefined;
  let previousContextManager: StackContextManager | undefined;

  const shutdown = async () => {
    if (rateLimiter) {
      rateLimiter.stop();
    }

    const shutdownPromises = [tracerProvider.shutdown(), meterProvider.shutdown()];

    if (diagnosticsMeter) {
      shutdownPromises.push(diagnosticsMeter.shutdown());
    }

    const results = await Promise.allSettled(shutdownPromises);

    trace.disable?.();

    if (contextManager) {
      otelContext.disable?.();
      contextManager.disable?.();

      if (previousContextManager && previousContextManager !== contextManager) {
        otelContext.setGlobalContextManager(previousContextManager);
        if (typeof (previousContextManager as { enable?: () => void }).enable === 'function') {
          (previousContextManager as { enable?: () => void }).enable?.();
        }
      }
    }

    for (const result of results) {
      if (result.status === 'rejected') {
        throw result.reason;
      }
    }
  };

  const setSamplingRatio = (ratio: number) => {
    mutableSampler.setRatio(ratio);
  };

  const getSamplingRatio = () => {
    return mutableSampler.getRatio();
  };

  const getExporterMetrics = () => {
    return {
      traceExporter:
        traceExporter && 'getQueueMetrics' in traceExporter
          ? (traceExporter as ReactNativeOTLPTraceExporter).getQueueMetrics()
          : null,
      metricExporter:
        metricExporter && 'getQueueMetrics' in metricExporter
          ? (metricExporter as ReactNativeOTLPMetricsExporter).getQueueMetrics()
          : null,
    };
  };

  return {
    tracerProvider,
    meterProvider,
    rateLimiter,
    diagnosticsMeter,
    shutdown,
    setSamplingRatio,
    getSamplingRatio,
    getExporterMetrics,
  };
}