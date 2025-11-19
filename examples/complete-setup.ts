/**
 * Complete example showcasing all MTN Telemetry SDK features
 * 
 * This example demonstrates:
 * - Reliable export with offline queue and retry
 * - Dynamic sampling control
 * - PII protection and attribute filtering
 * - Rate limiting
 * - SDK health monitoring
 */

import { MTNOTel } from '../src/mtno-tel';
import type { OTelRNOptions } from '../src/types';
import { PII_PATTERNS } from '../src/utils/attribute-sanitizer';

// Type for navigation ref (use your actual navigation library types)
type NavigationContainerRef<T = any> = {
  current: any;
};

/**
 * Initialize telemetry with all advanced features
 */
export async function initProductionTelemetry(
  navigationRef?: NavigationContainerRef<any>
) {
  const options: OTelRNOptions = {
    // Basic configuration
    serviceName: 'mtn-mobile-app',
    environment: process.env.NODE_ENV || 'production',
    release: '1.2.3', // Your app version

    // OTLP Collector configuration with reliability features
    otlp: {
      tracesUrl: 'https://otel-collector.mtn.com/v1/traces',
      metricsUrl: 'https://otel-collector.mtn.com/v1/metrics',
      headers: {
        'x-api-key': process.env.OTEL_API_KEY || '',
        'x-tenant-id': 'mtn',
      },
      timeoutMillis: 30000, // 30s timeout

      // React Native optimized exporter (auto-detected, but explicit is better)
      useReactNativeExporter: true,

      // Reliable export with queue and retry
      maxQueueSize: 200, // Queue up to 200 batches
      retryAttempts: 5, // Retry up to 5 times
      retryBackoffBase: 1000, // Start with 1s backoff
      retryBackoffMax: 30000, // Max 30s backoff

      // Persist queue to survive app restarts
      // Requires: @react-native-async-storage/async-storage
      enablePersistence: true,

      // Network adapter automatically pauses/resumes based on connectivity
      // Requires: @react-native-community/netinfo
      // If not available, falls back to always-online behavior
    },

    // Sampling configuration
    // Start with 10% sampling, adjust dynamically based on user tier
    samplingRatio: 0.1,

    // PII protection - block sensitive attributes
    attributeSanitizer: {
      blockedKeyPatterns: [
        // Block common PII patterns
        PII_PATTERNS.email,
        PII_PATTERNS.phone,
        PII_PATTERNS.password,
        PII_PATTERNS.creditCard,
        PII_PATTERNS.ssn,
        PII_PATTERNS.address,

        // Block authentication tokens
        /token/i,
        /authorization/i,
        /bearer/i,
        /api[-_]?key/i,

        // Block session identifiers that might be PII
        /session[-_]?id/i,
      ],

      // Limit attribute value length to prevent large payloads
      maxValueLength: 1000,

      // Optional: use allowlist instead of blocklist
      // allowedKeys: ['user.id', 'http.method', 'http.status_code', ...],
    },

    // Rate limiting to prevent telemetry bursts
    rateLimiter: {
      spans: {
        maxTokens: 100, // Allow burst of 100 spans
        refillRate: 10, // Refill 10 tokens per second
      },
      metrics: {
        maxTokens: 50,
        refillRate: 5,
      },
      events: {
        maxTokens: 20,
        refillRate: 2,
      },
    },

    // Enable SDK internal diagnostics
    enableDiagnostics: true,

    // Auto-instrumentation toggles
    enableFetch: true,
    enableNavigation: true,
    enableAppState: true,

    // Navigation reference
    navigationRef: navigationRef?.current,

    // Custom resource attributes
    attributes: {
      'app.platform': 'react-native',
      'app.name': 'MTN Mobile Banking',
    },
  };

  try {
    const telemetry = await MTNOTel.init(options);
    console.log('✅ MTN Telemetry initialized successfully');

    // Setup health monitoring
    setupHealthMonitoring(telemetry);

    // Setup dynamic sampling based on user context
    setupDynamicSampling(telemetry);

    return telemetry;
  } catch (error) {
    console.error('❌ Failed to initialize telemetry:', error);
    throw error;
  }
}

/**
 * Monitor SDK health and log warnings
 */
function setupHealthMonitoring(telemetry: Awaited<ReturnType<typeof MTNOTel.init>>) {
  // Check health every minute
  const healthCheckInterval = setInterval(() => {
    const exporterMetrics = telemetry.getExporterMetrics();
    const rateLimiterMetrics = telemetry.getRateLimiterMetrics();

    // Check trace exporter health
    if (exporterMetrics.traceExporter) {
      const { queueSize, droppedBatches, failedExports, lastExportTime } =
        exporterMetrics.traceExporter;

      if (queueSize > 150) {
        console.warn(`⚠️ High queue size: ${queueSize} batches`);
      }

      if (droppedBatches > 50) {
        console.error(`❌ Too many dropped batches: ${droppedBatches}`);
      }

      if (lastExportTime && Date.now() - lastExportTime > 5 * 60 * 1000) {
        console.warn(`⚠️ No exports in last 5 minutes`);
      }

      console.log(
        `📊 Trace Export Health: Queue=${queueSize}, Dropped=${droppedBatches}, Failed=${failedExports}`
      );
    }

    // Check rate limiter
    if (rateLimiterMetrics) {
      const { spansDropped, metricsDropped, eventsDropped } = rateLimiterMetrics;

      if (spansDropped > 1000) {
        console.warn(`⚠️ High span drop rate: ${spansDropped} dropped`);
      }

      console.log(
        `🚦 Rate Limiter: Spans=${spansDropped}, Metrics=${metricsDropped}, Events=${eventsDropped}`
      );
    }
  }, 60_000);

  // Cleanup on shutdown
  return () => clearInterval(healthCheckInterval);
}

/**
 * Adjust sampling dynamically based on user tier or environment
 */
function setupDynamicSampling(telemetry: Awaited<ReturnType<typeof MTNOTel.init>>) {
  // Example: Adjust sampling based on user tier
  const adjustSamplingForUser = (userTier: 'free' | 'premium' | 'enterprise') => {
    switch (userTier) {
      case 'enterprise':
        telemetry.setSamplingRatio(1.0); // 100% for enterprise
        console.log('📈 Sampling: 100% (enterprise user)');
        break;
      case 'premium':
        telemetry.setSamplingRatio(0.5); // 50% for premium
        console.log('📊 Sampling: 50% (premium user)');
        break;
      case 'free':
      default:
        telemetry.setSamplingRatio(0.05); // 5% for free
        console.log('📉 Sampling: 5% (free user)');
        break;
    }
  };

  // Example: Increase sampling during specific time windows (e.g., debugging)
  const enableDebugMode = () => {
    telemetry.setSamplingRatio(1.0);
    console.log('🐛 Debug mode: 100% sampling');
  };

  return { adjustSamplingForUser, enableDebugMode };
}

/**
 * Example App.tsx integration
 */
export function ExampleAppIntegration() {
  // This is pseudocode showing integration pattern
  /*
  import { useEffect, useRef } from 'react';
  import { NavigationContainer } from '@react-navigation/native';
  import { MTNOTel } from '../src/mtno-tel';
  import { initProductionTelemetry } from './complete-setup';

  export default function App() {
    const navigationRef = useRef<NavigationContainerRef<any>>(null);
    const [telemetry, setTelemetry] = useState<any>(null);

    useEffect(() => {
      let instance: any;

      initProductionTelemetry(navigationRef)
        .then((tel) => {
          instance = tel;
          setTelemetry(tel);
        })
        .catch(console.error);

      return () => {
        MTNOTel.detachNavigation();
        instance?.flushAndShutdown().catch(console.error);
      };
    }, []);

    useEffect(() => {
      if (navigationRef.current) {
        MTNOTel.attachNavigation(navigationRef.current);
      }
    }, [navigationRef.current]);

    return (
      <NavigationContainer
        ref={navigationRef}
        onReady={() => MTNOTel.attachNavigation(navigationRef.current)}
      >
        <YourAppNavigator />
      </NavigationContainer>
    );
  }
  */
}

/**
 * Testing configuration with immediate export and no queue
 */
export async function initTestTelemetry() {
  const options: OTelRNOptions = {
    serviceName: 'mtn-mobile-app-test',
    environment: 'test',
    
    otlp: {
      tracesUrl: 'http://localhost:4318/v1/traces',
      metricsUrl: 'http://localhost:4318/v1/metrics',
      // No queue, no retry for tests - immediate export
      useReactNativeExporter: false,
    },

    // 100% sampling in tests
    samplingRatio: 1.0,

    // No rate limiting in tests
    rateLimiter: undefined,

    enableDiagnostics: false,
  };

  return MTNOTel.init(options);
}
