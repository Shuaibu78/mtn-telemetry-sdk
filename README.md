# MTN Telemetry SDK

## MTN Telemetry SDK is a lightweight OpenTelemetry wrapper for React and React Native applications, designed to help developers collect traces, metrics, and logs with minimal configuration

### Features

* Easy initialization for React and React Native apps
* Automatic instrumentation for:
  * Navigation
  * API requests / network calls
* Supports custom spans and metrics
* TypeScript-ready, with type definitions
* Compatible with GitHub Packages for easy installation

### Installation

Install via npm:

``npm i @mukhy/mtn-telemetry-sdk
``

or via yarn:

``yarn add @mukhy/mtn-telemetry-sdk
``

**Make sure your project uses React >=18.0.0 and React Native >=0.72.0.**

#### Getting Started

1. Initialize the SDK

Create a file like src/telemetry/initTelemetry.ts:

```typescript
import { MTNOTel, type OTelRNOptions } from '@mukhy/mtn-telemetry-sdk';

export async function initTelemetry(navigationRef?: OTelRNOptions['navigationRef']) {
  const options: OTelRNOptions = {
    serviceName: 'demo-app',
    environment: 'production',
    navigationRef,
    samplingRatio: 1,
    otlp: {
      tracesUrl: 'https://collector.example.com/v1/traces',
      metricsUrl: 'https://collector.example.com/v1/metrics',
      headers: {
        Authorization: 'Bearer example-token',
      },
    },
  };

  return MTNOTel.init(options);
}

```

2. Integrate in React / React Native App
In your root component (e.g., App.tsx):

```typescript
import { useEffect, useRef } from 'react';
import { NavigationContainer, type NavigationContainerRef } from '@react-navigation/native';
import { MTNOTel } from '@mukhy/mtn-telemetry-sdk';
import { initTelemetry } from './telemetry/initTelemetry';
import MainStack from './screens/MainStack';

export default function App() {
  const navigationRef = useRef<NavigationContainerRef<any> | null>(null);

  useEffect(() => {
    let telemetry: Awaited<ReturnType<typeof initTelemetry>> | undefined;

    initTelemetry(navigationRef.current)
      .then((instance) => (telemetry = instance))
      .catch((err) => console.warn('Failed to initialize telemetry', err));

    return () => {
      MTNOTel.detachNavigation();
      telemetry?.flushAndShutdown().catch((err) => {
        console.warn('Failed to flush telemetry', err);
      });
    };
  }, []);

  return (
    <NavigationContainer
      ref={navigationRef}
      onReady={() => MTNOTel.attachNavigation(navigationRef.current)}
    >
      <MainStack />
    </NavigationContainer>
  );
}
```

Using in React (Web)

```typescript
import { MTNOTel } from '@triplemcoder14/mtn-telemetry-sdk';

MTNOTel.init({
  serviceName: 'web-app',
  environment: 'staging',
  otlp: {
    tracesUrl: 'https://collector.example.com/v1/traces',
  },
});
```

3. Creating Custom Spans

You can measure the performance of any async operation:

```typescript
import { startSpan, endSpan } from 'mtn-telemetry-sdk';

async function fetchUserData() {
  const span = startSpan('fetch_user_data', { url: '/users' });
  try {
    const response = await fetch('/users');
    const data = await response.json();
    return data;
  } finally {
    endSpan(span);
  }
}
```

4. Automatic Navigation Instrumentation (Optional)
If using React Navigation:

```typescript
import { useNavigationContainerRef } from '@react-navigation/native';
import { MTNOTel } from 'mtn-telemetry-sdk';

const navigationRef = useNavigationContainerRef();

useEffect(() => {
  MTNOTel.attachNavigation(navigationRef);
  return () => MTNOTel.detachNavigation();
}, [navigationRef]);

return (
  <NavigationContainer ref={navigationRef}>
    <MainStack />
  </NavigationContainer>
);
```

Configuration Options

The ``OTELRNOptions`` object can include:

| Option             | Type                    | Description                                                                  |
| ------------------ | ----------------------- | ---------------------------------------------------------------------------- |
| `serviceName`      | string                  | Required service name passed to the OpenTelemetry resource.                  |
| `environment`      | string                  | Optional deployment environment tag (`dev`, `staging`, `prod`, …).           |
| `release`          | string                  | Optional release/build identifier; falls back to `react-native-device-info`. |
| `otlp`             | object                  | Optional OTLP exporter configuration.                                        |
| `otlp.tracesUrl`   | string                  | Custom OTLP HTTP traces endpoint (defaults to `http://localhost:4318`).      |
| `otlp.metricsUrl`  | string                  | Custom OTLP HTTP metrics endpoint.                                           |
| `otlp.headers`     | Record<string, string>  | Headers injected into every OTLP export request.                             |
| `enableFetch`      | boolean                 | Toggle automatic fetch instrumentation (defaults to `true`).                 |
| `enableNavigation` | boolean                 | Toggle React Navigation instrumentation (defaults to `true`).                |
| `enableAppState`   | boolean                 | Toggle React Native AppState spans and metrics (defaults to `true`).         |
| `navigationRef`    | NavigationContainerLike | Optional navigation container to attach automatically during init.          |
| `attributes`       | Record<string, unknown> | Extra resource attributes merged into the default OpenTelemetry resource.    |
| `samplingRatio`    | number                  | Root sampler trace-id ratio (defaults to `1.0`).                             |

Built-in Instrumentations

* Fetch – wraps ``globalThis.fetch``, injects ``traceparent``, restores on shutdown.
* React Navigation – emits spans per screen transition.
* AppState – captures foreground/background transitions as metrics.

## Advanced Features

### Reliable Export with Offline Queue & Retry

The SDK includes robust offline support with automatic retry and exponential backoff for mobile environments:

```typescript
const options: OTelRNOptions = {
  serviceName: 'mobile-app',
  otlp: {
    tracesUrl: 'https://collector.example.com/v1/traces',
    metricsUrl: 'https://collector.example.com/v1/metrics',
    // Enable queue with automatic retry
    maxQueueSize: 100, // Max batches to queue
    retryAttempts: 3, // Retry failed exports up to 3 times
    retryBackoffBase: 1000, // Start with 1s backoff
    retryBackoffMax: 30000, // Max 30s backoff
    // Enable disk persistence (survives app restarts)
    enablePersistence: true,
    // Automatically uses React Native exporters
    useReactNativeExporter: true,
  },
};

await MTNOTel.init(options);
```

**Features:**

* **Automatic queue** for telemetry when network is unavailable
* **Exponential backoff** with jitter for retries
* **Disk persistence** using AsyncStorage (optional, requires `@react-native-async-storage/async-storage`)
* **Network awareness** pauses sending when offline, resumes when online (requires `@react-native-community/netinfo`)

### Dynamic Sampling

Control sampling ratio at runtime to manage costs and data volume:

```typescript
await MTNOTel.init({
  serviceName: 'my-app',
  samplingRatio: 0.1, // Sample 10% of traces initially
});

// Later, adjust sampling based on environment or user tier
if (isPremiumUser) {
  MTNOTel.setSamplingRatio(1.0); // 100% sampling for premium users
} else {
  MTNOTel.setSamplingRatio(0.05); // 5% for others
}

// Check current sampling ratio
const currentRatio = MTNOTel.getSamplingRatio();
console.log(`Current sampling: ${currentRatio * 100}%`);
```

### Attribute Filtering & PII Protection

Protect sensitive data with built-in attribute sanitization:

```typescript
import { PII_PATTERNS } from '@mukhy/mtn-telemetry-sdk';

await MTNOTel.init({
  serviceName: 'secure-app',
  attributeSanitizer: {
    // Block common PII fields
    blockedKeyPatterns: [
      PII_PATTERNS.email,
      PII_PATTERNS.phone,
      PII_PATTERNS.password,
      /api[-_]?key/i,
      /bearer/i,
    ],
    // Or use allowlist approach
    allowedKeys: ['user.id', 'request.method', 'http.status_code'],
    // Limit attribute value length
    maxValueLength: 500,
  },
});
```

**Built-in PII patterns:**

* `PII_PATTERNS.email`
* `PII_PATTERNS.phone`
* `PII_PATTERNS.password`
* `PII_PATTERNS.creditCard`
* `PII_PATTERNS.ssn`
* `PII_PATTERNS.address`
* `PII_PATTERNS.name`
* `PII_PATTERNS.dob`
* `PII_PATTERNS.ip`

### Rate Limiting

Prevent telemetry bursts from overwhelming your backend:

```typescript
await MTNOTel.init({
  serviceName: 'rate-limited-app',
  rateLimiter: {
    spans: {
      maxTokens: 100, // Allow burst of 100 spans
      refillRate: 10, // Refill 10 tokens/second
    },
    metrics: {
      maxTokens: 50,
      refillRate: 5,
    },
  },
});

// Check rate limiter stats
const stats = MTNOTel.getRateLimiterMetrics();
console.log('Dropped spans:', stats?.spansDropped);
```

### SDK Health & Diagnostics

Monitor the SDK's own performance:

```typescript
await MTNOTel.init({
  serviceName: 'monitored-app',
  enableDiagnostics: true, // Enable SDK internal metrics
  otlp: {
    tracesUrl: '...',
    maxQueueSize: 100,
    enablePersistence: true,
  },
});

// Get exporter queue metrics
const exporterMetrics = MTNOTel.getExporterMetrics();
console.log('Queue size:', exporterMetrics.traceExporter?.queueSize);
console.log('Dropped batches:', exporterMetrics.traceExporter?.droppedBatches);
console.log('Last export:', new Date(exporterMetrics.traceExporter?.lastExportTime));

// Get rate limiter metrics
const rateLimiterMetrics = MTNOTel.getRateLimiterMetrics();
console.log('Spans dropped by rate limiter:', rateLimiterMetrics?.spansDropped);
```

**Available diagnostic metrics:**

* `mtn.sdk.queue.size` - Current export queue length
* `mtn.sdk.queue.dropped_batches` - Total dropped batches
* `mtn.sdk.sampling.ratio` - Current sampling ratio

### Complete Example with All Features

```typescript
import { MTNOTel, type OTelRNOptions, PII_PATTERNS } from '@mukhy/mtn-telemetry-sdk';

const telemetryOptions: OTelRNOptions = {
  serviceName: 'production-mobile-app',
  environment: 'production',
  release: '1.2.3',
  
  // OTLP export configuration with reliability
  otlp: {
    tracesUrl: 'https://otel-collector.mtn.com/v1/traces',
    metricsUrl: 'https://otel-collector.mtn.com/v1/metrics',
    headers: {
      'x-api-key': 'your-api-key',
    },
    // Reliable export
    useReactNativeExporter: true,
    maxQueueSize: 200,
    retryAttempts: 5,
    enablePersistence: true,
    timeoutMillis: 30000,
  },
  
  // Sampling
  samplingRatio: 0.1, // 10% sampling
  
  // PII protection
  attributeSanitizer: {
    blockedKeyPatterns: [
      PII_PATTERNS.email,
      PII_PATTERNS.phone,
      PII_PATTERNS.password,
      /token/i,
      /authorization/i,
    ],
    maxValueLength: 1000,
  },
  
  // Rate limiting
  rateLimiter: {
    spans: { maxTokens: 100, refillRate: 10 },
    metrics: { maxTokens: 50, refillRate: 5 },
  },
  
  // SDK diagnostics
  enableDiagnostics: true,
  
  // Instrumentations
  enableFetch: true,
  enableNavigation: true,
  enableAppState: true,
};

// Initialize
const telemetry = await MTNOTel.init(telemetryOptions);

// Use dynamic sampling based on user tier
if (user.isPremium) {
  telemetry.setSamplingRatio(1.0);
}

// Monitor SDK health
setInterval(() => {
  const metrics = telemetry.getExporterMetrics();
  if (metrics.traceExporter?.droppedBatches > 100) {
    console.warn('High drop rate detected!');
  }
}, 60000);
```

Shutdown & Testing
``MTNOTel.init()`` resolves to a singleton instance.

```typescript
const telemetry = await MTNOTel.init({ serviceName: 'demo-app' });
// ... run tests or logic
await telemetry.flushAndShutdown();
```

## Migration Guide

### Upgrading from 1.0.x to 1.1.x

**New Features:**

* Offline queue with retry and persistence
* Dynamic sampling control
* Attribute sanitization and PII filtering
* Rate limiting
* SDK health metrics

**Breaking Changes:**
None - all new features are opt-in via configuration.

**Recommended Changes:**

1. **Enable reliable export for mobile apps:**

```typescript
otlp: {
  useReactNativeExporter: true,
  maxQueueSize: 100,
  retryAttempts: 3,
  enablePersistence: true,
}
```

2. **Add PII protection:**

```typescript
import { PII_PATTERNS } from '@mukhy/mtn-telemetry-sdk';

attributeSanitizer: {
  blockedKeyPatterns: [PII_PATTERNS.email, PII_PATTERNS.phone, PII_PATTERNS.password],
}
```

3. **Install optional dependencies (for full offline support):**

```bash
npm install @react-native-async-storage/async-storage @react-native-community/netinfo
```

Publishing & Versioning

* The SDK is hosted on GitHub Packages:
``npm install @triplemcoder/mtn-telemetry-sdk``

Always increment ``version`` in ``package.json`` before publishing.

Contributing

1. Fork the repo
2. Create a feature branch:
   ``git checkout -b feature/my-feature``
3. Commit changes
4. Push branch and open a PR
