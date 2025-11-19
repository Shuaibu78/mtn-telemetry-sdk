import type { BasicTracerProvider } from '@opentelemetry/sdk-trace-base';
import type { MeterProvider } from '@opentelemetry/sdk-metrics';
import type { TelemetryRateLimiter } from '../utils/rate-limiter';

export interface ProviderBundle {
  tracerProvider: BasicTracerProvider;
  meterProvider: MeterProvider;
  rateLimiter?: TelemetryRateLimiter;
  diagnosticsMeter?: MeterProvider;
  shutdown: () => Promise<void>;
  setSamplingRatio: (ratio: number) => void;
  getSamplingRatio: () => number;
  getExporterMetrics: () => {
    traceExporter: any;
    metricExporter: any;
  };
}
