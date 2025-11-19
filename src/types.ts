import type { PersistenceAdapter, NetworkAdapter } from './exporters/queue';
import type { AttributeSanitizerOptions } from './utils/attribute-sanitizer';
import type { RateLimiterConfig } from './utils/rate-limiter';

export interface NavigationContainerLike {
  addListener?(event: string, listener: () => void): void | (() => void);
  removeListener?(event: string, listener: () => void): void;
  getCurrentRoute?(): { name?: string | undefined } | undefined;
}

export interface OTLPExporterOptions {
  tracesUrl?: string;
  metricsUrl?: string;
  headers?: Record<string, string>;
  timeoutMillis?: number;
  useReactNativeExporter?: boolean;
  // Queue and reliability options
  maxQueueSize?: number;
  retryAttempts?: number;
  retryBackoffBase?: number;
  retryBackoffMax?: number;
  enablePersistence?: boolean;
  persistenceAdapter?: PersistenceAdapter;
  networkAdapter?: NetworkAdapter;
}

export interface OTelRNOptions {
  serviceName: string;
  environment?: string;
  release?: string;
  otlp?: OTLPExporterOptions;
  enableFetch?: boolean;
  enableNavigation?: boolean;
  enableAppState?: boolean;
  samplingRatio?: number;
  attributes?: Record<string, any>;
  navigationRef?: NavigationContainerLike | null;
  // Attribute filtering and PII protection
  attributeSanitizer?: AttributeSanitizerOptions;
  // Rate limiting
  rateLimiter?: RateLimiterConfig;
  // SDK diagnostics
  enableDiagnostics?: boolean;
}
