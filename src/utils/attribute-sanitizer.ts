import type { Attributes } from '@opentelemetry/api';

export type AttributeFilterFn = (key: string, value: unknown) => boolean;

export interface AttributeSanitizerOptions {
  allowedKeys?: string[];
  blockedKeys?: string[];
  allowedKeyPatterns?: RegExp[];
  blockedKeyPatterns?: RegExp[];
  customFilter?: AttributeFilterFn;
  redactValue?: string;
  maxValueLength?: number;
}

export class AttributeSanitizer {
  private readonly allowedKeys?: Set<string>;
  private readonly blockedKeys?: Set<string>;
  private readonly allowedKeyPatterns?: RegExp[];
  private readonly blockedKeyPatterns?: RegExp[];
  private readonly customFilter?: AttributeFilterFn;
  private readonly redactValue: string;
  private readonly maxValueLength?: number;

  constructor(options: AttributeSanitizerOptions = {}) {
    this.allowedKeys = options.allowedKeys
      ? new Set(options.allowedKeys)
      : undefined;
    this.blockedKeys = options.blockedKeys
      ? new Set(options.blockedKeys)
      : undefined;
    this.allowedKeyPatterns = options.allowedKeyPatterns;
    this.blockedKeyPatterns = options.blockedKeyPatterns;
    this.customFilter = options.customFilter;
    this.redactValue = options.redactValue ?? "[REDACTED]";
    this.maxValueLength = options.maxValueLength;
  }

  sanitize(attributes: Attributes | undefined): Attributes {
    if (!attributes) {
      return {};
    }

    const sanitized: Attributes = {};

    for (const [key, value] of Object.entries(attributes)) {
      if (!this.shouldInclude(key, value)) {
        continue;
      }

      sanitized[key] = this.sanitizeValue(value) as any;
    }

    return sanitized;
  }

  private shouldInclude(key: string, value: unknown): boolean {
    if (this.blockedKeys?.has(key)) {
      return false;
    }

    if (this.blockedKeyPatterns?.some((pattern) => pattern.test(key))) {
      return false;
    }

    if (this.allowedKeys && !this.allowedKeys.has(key)) {
      return false;
    }

    if (
      this.allowedKeyPatterns &&
      !this.allowedKeyPatterns.some((pattern) => pattern.test(key))
    ) {
      return false;
    }

    if (this.customFilter && !this.customFilter(key, value)) {
      return false;
    }

    return true;
  }

  private sanitizeValue(value: unknown): unknown {
    if (value == null) {
      return value;
    }

    if (typeof value === "string") {
      if (this.maxValueLength && value.length > this.maxValueLength) {
        return value.substring(0, this.maxValueLength) + "...";
      }
      return value;
    }

    if (typeof value === "number" || typeof value === "boolean") {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.sanitizeValue(item));
    }

    if (typeof value === "object") {
      const sanitized: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(
        value as Record<string, unknown>
      )) {
        if (this.shouldInclude(key, val)) {
          sanitized[key] = this.sanitizeValue(val);
        }
      }
      return sanitized;
    }

    return String(value);
  }
}

export const PII_PATTERNS = {
  email: /email|e-mail|mail/i,
  phone: /phone|mobile|tel|telephone/i,
  ssn: /ssn|social.?security/i,
  creditCard: /card|credit|cc.?number/i,
  password: /pass|password|pwd|secret|token|key|auth/i,
  address: /address|street|city|zip|postal/i,
  name: /name|first.?name|last.?name|full.?name/i,
  dob: /birth|dob|age/i,
  ip: /ip.?address|ip.?addr/i,
};

export function createPIISanitizer(
  additionalOptions: AttributeSanitizerOptions = {}
): AttributeSanitizer {
  return new AttributeSanitizer({
    blockedKeyPatterns: [
      ...Object.values(PII_PATTERNS),
      ...(additionalOptions.blockedKeyPatterns ?? []),
    ],
    ...additionalOptions,
  });
}
