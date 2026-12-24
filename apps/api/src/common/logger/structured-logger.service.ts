export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

export interface StructuredLogPayload {
  timestamp: string;
  level: LogLevel;
  context: string;
  message: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /credential/i,
  /private_key/i,
  /recovery_?code/i,
  /totp/i,
];

export function sanitizeLogData(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Check for JWT token pattern
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
      return '[REDACTED_JWT]';
    }
    return value;
  }
  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogData(item, depth + 1));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(k));
    if (isSensitive) {
      sanitized[k] = '[REDACTED]';
    } else {
      sanitized[k] = sanitizeLogData(v, depth + 1);
    }
  }
  return sanitized;
}

export class StructuredLogger {
  private readonly context: string;

  constructor(context = 'NovaraAPI') {
    this.context = context;
  }

  public info(message: string, metadata?: Record<string, unknown>, correlationId?: string): void {
    this.emit('info', message, metadata, correlationId);
  }

  public warn(message: string, metadata?: Record<string, unknown>, correlationId?: string): void {
    this.emit('warn', message, metadata, correlationId);
  }

  public error(message: string, metadata?: Record<string, unknown>, correlationId?: string): void {
    this.emit('error', message, metadata, correlationId);
  }

  public debug(message: string, metadata?: Record<string, unknown>, correlationId?: string): void {
    if (process.env.NODE_ENV !== 'production') {
      this.emit('debug', message, metadata, correlationId);
    }
  }

  private emit(
    level: LogLevel,
    message: string,
    metadata?: Record<string, unknown>,
    correlationId?: string,
  ): void {
    const sanitizedMetadata = metadata ? (sanitizeLogData(metadata) as Record<string, unknown>) : undefined;
    const payload: StructuredLogPayload = {
      timestamp: new Date().toISOString(),
      level,
      context: this.context,
      message,
      ...(correlationId && { correlationId }),
      ...(sanitizedMetadata && { metadata: sanitizedMetadata }),
    };

    const output = JSON.stringify(payload);
    if (level === 'error') {
      console.error(output);
    } else if (level === 'warn') {
      console.warn(output);
    } else {
      console.log(output);
    }
  }
}
