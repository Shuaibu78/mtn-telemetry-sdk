import { AppState } from 'react-native';
import { SpanKind, trace, type Meter } from '@opentelemetry/api';
import type { TelemetryRateLimiter } from '../utils/rate-limiter';

export function installAppStateInstrumentation(
  meter: Meter,
  rateLimiter?: TelemetryRateLimiter
) {
  const tracer = trace.getTracer('mtn-sdk:appstate');

  const fgCounter = meter.createCounter('app.foreground.count');
  const bgCounter = meter.createCounter('app.background.count');

  let lastState = AppState.currentState;

  const listener = (state: string) => {
    if (state === 'active' && lastState !== 'active') {
      if (!rateLimiter || rateLimiter.canRecordMetric()) {
        fgCounter.add(1);
      }
      if (!rateLimiter || rateLimiter.canRecordSpan()) {
        tracer.startActiveSpan('App Foreground', { kind: SpanKind.INTERNAL }, (span) => span.end());
      }
    } else if ((state === 'background' || state === 'inactive') && lastState === 'active') {
      if (!rateLimiter || rateLimiter.canRecordMetric()) {
        bgCounter.add(1);
      }
      if (!rateLimiter || rateLimiter.canRecordSpan()) {
        tracer.startActiveSpan('App Background', { kind: SpanKind.INTERNAL }, (span) => span.end());
      }
    }
    lastState = state as any;
  };

  const subscription = AppState.addEventListener('change', listener);

  return async () => {
    subscription.remove?.();
  };
}
