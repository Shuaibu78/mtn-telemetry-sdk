# Changelog

All notable changes to the MTN Telemetry SDK will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2025-11-19

### Added

#### Reliable Export with Offline Queue & Retry

- **Export queue with automatic retry** - Batches are queued when network is unavailable
- **Exponential backoff with jitter** - Intelligent retry strategy prevents thundering herd
- **Configurable queue size** - Control memory usage with `maxQueueSize` option
- **Disk persistence support** - Queue survives app restarts using AsyncStorage (optional)
- **Network awareness** - Automatic pause/resume based on connectivity (requires @react-native-community/netinfo)
- **Queue health metrics** - Monitor queue size, dropped batches, and export success/failure rates

Configuration options:

```typescript
otlp: {
  maxQueueSize: 100,
  retryAttempts: 3,
  retryBackoffBase: 1000,
  retryBackoffMax: 30000,
  enablePersistence: true,
}
```

#### React Native Optimized Exporters

- **Automatic RN exporter selection** - Uses React Native-safe exporters by default when running in RN environment
- **Custom OTLP implementation** - Built-in ReactNativeOTLPTraceExporter and ReactNativeOTLPMetricsExporter
- **Runtime globals handling** - Properly handles fetch, AbortController, btoa, and Buffer across environments
- **Explicit control** - Option to force RN exporter usage with `useReactNativeExporter: true`

#### Dynamic Sampling Control

- **Runtime sampling updates** - Change sampling ratio without restarting the app
- **Per-user or per-environment sampling** - Tailor telemetry volume based on user tier or environment
- **Persistent sampling configuration** - Sampling changes persist across sessions
- **Query current sampling** - `getSamplingRatio()` returns active sampling rate

New APIs:

```typescript
MTNOTel.setSamplingRatio(0.1); // 10% sampling
const ratio = MTNOTel.getSamplingRatio();
```

#### Attribute Filtering & PII Protection

- **Built-in PII patterns** - Pre-configured regex patterns for common PII (email, phone, password, SSN, etc.)
- **Flexible filtering** - Support for allowlists, blocklists, and custom filter functions
- **Attribute sanitization** - Applied to all spans, metrics, and events before export
- **Value length limits** - Truncate long attribute values to prevent oversized payloads
- **Global and per-instrumentation** - Configure filtering at SDK level or per instrumentation

Built-in PII patterns:

- `PII_PATTERNS.email`
- `PII_PATTERNS.phone`
- `PII_PATTERNS.password`
- `PII_PATTERNS.creditCard`
- `PII_PATTERNS.ssn`
- `PII_PATTERNS.address`
- `PII_PATTERNS.name`
- `PII_PATTERNS.dob`
- `PII_PATTERNS.ip`

Configuration:

```typescript
attributeSanitizer: {
  blockedKeyPatterns: [PII_PATTERNS.email, PII_PATTERNS.phone],
  maxValueLength: 500,
}
```

#### Rate Limiting

- **Token bucket algorithm** - Prevent telemetry bursts from overwhelming backend
- **Per-type rate limits** - Separate limits for spans, metrics, and events
- **Configurable refill rates** - Control sustained throughput
- **Drop count tracking** - Monitor how many events were rate-limited

Configuration:

```typescript
rateLimiter: {
  spans: { maxTokens: 100, refillRate: 10 },
  metrics: { maxTokens: 50, refillRate: 5 },
}
```

#### SDK Health & Diagnostics

- **Internal metrics** - SDK emits metrics about its own performance
- **Exporter queue metrics** - Track queue size, dropped batches, last export time
- **Rate limiter metrics** - Monitor dropped spans/metrics/events
- **Sampling ratio metric** - Observe current sampling configuration
- **Programmatic access** - Query metrics via API for alerting or dashboards

Available metrics:

- `mtn.sdk.queue.size` - Current export queue length
- `mtn.sdk.queue.dropped_batches` - Total dropped batches
- `mtn.sdk.sampling.ratio` - Current sampling ratio

APIs:

```typescript
const exporterMetrics = MTNOTel.getExporterMetrics();
const rateLimiterMetrics = MTNOTel.getRateLimiterMetrics();
```

### Changed

- **Instrumentations now support rate limiting** - All auto-instrumentations (fetch, navigation, app-state) respect rate limiter configuration
- **Enhanced error handling** - Better error messages and diagnostics throughout
- **Improved TypeScript types** - More accurate type definitions for all new features
- **Updated dependencies** - Added `@opentelemetry/core` for ExportResultCode

### Documentation

- **Comprehensive README updates** - Added advanced features section with examples
- **Migration guide** - Clear upgrade path from 1.0.x to 1.1.x
- **Complete example** - Full-featured example in `examples/complete-setup.ts`
- **API documentation** - Detailed docs for all new APIs and configuration options

### Optional Dependencies

- `@react-native-async-storage/async-storage@^1.23.0` - Required for disk persistence
- `@react-native-community/netinfo@^11.3.0` - Required for network awareness

### Breaking Changes

None - all new features are opt-in via configuration. Existing code continues to work without modification.

### Upgrade Notes

1. **Install optional dependencies for full offline support:**

   ```bash
   npm install @react-native-async-storage/async-storage @react-native-community/netinfo
   ```

2. **Enable reliable export (recommended for mobile apps):**

   ```typescript
   otlp: {
     useReactNativeExporter: true,
     maxQueueSize: 100,
     retryAttempts: 3,
     enablePersistence: true,
   }
   ```

3. **Add PII protection (recommended for production):**

   ```typescript
   import { PII_PATTERNS } from '@mukhy/mtn-telemetry-sdk';
   
   attributeSanitizer: {
     blockedKeyPatterns: [
       PII_PATTERNS.email,
       PII_PATTERNS.phone,
       PII_PATTERNS.password,
     ],
   }
   ```

4. **Enable diagnostics for monitoring:**

   ```typescript
   enableDiagnostics: true
   ```

## [1.0.2] - 2025-11-XX

### Fixed

- Minor bug fixes and improvements

## [1.0.0] - 2025-XX-XX

### Added

- Initial release
- Basic OpenTelemetry trace and metrics support
- Auto-instrumentation for fetch, React Navigation, and app state
- OTLP HTTP exporter support
- React Native compatibility
- TypeScript support
