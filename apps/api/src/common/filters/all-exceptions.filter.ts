import type { Request, Response, NextFunction } from 'express';
import { StructuredLogger } from '../logger/structured-logger.service.ts';

const logger = new StructuredLogger('AllExceptionsFilter');

export interface StandardErrorResponse {
  success: false;
  statusCode: number;
  message: string;
  error: string;
  timestamp: string;
  path: string;
  correlationId?: string;
}

export function allExceptionsFilter(
  err: Error | any,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode = typeof err?.status === 'number' ? err.status : 500;

  // Domain error status code mapping
  if (err?.name === 'ZodError' || Array.isArray(err?.issues)) {
    statusCode = 400;
  } else if (err?.name === 'DoubleEntryBalanceError') {
    statusCode = 422;
  } else if (err?.name === 'DuplicateIdempotencyKeyError') {
    statusCode = 409;
  } else if (err?.name === 'PostedRecordImmutableError') {
    statusCode = 403;
  } else if (err?.message?.includes('does not exist') || err?.message?.includes('not found')) {
    if (statusCode === 500) statusCode = 404;
  } else if (err?.message?.includes('validation failed') || err?.message?.includes('cannot be parsed') || err?.message?.includes('must be strictly positive')) {
    if (statusCode === 500) statusCode = 400;
  }

  const correlationId = (req.headers['x-correlation-id'] as string) || `err-${Date.now()}`;

  const logMeta = {
    name: err?.name,
    statusCode,
    stack: statusCode >= 500 && process.env.NODE_ENV !== 'production' ? err?.stack : undefined,
    url: req.originalUrl,
    method: req.method,
  };

  if (statusCode >= 500) {
    logger.error(err?.message || 'Unhandled server exception', logMeta, correlationId);
  } else if (statusCode === 401) {
    logger.debug(err?.message || 'Authentication required', logMeta, correlationId);
  } else {
    logger.warn(err?.message || 'Request rejected', logMeta, correlationId);
  }

  const clientResponse: StandardErrorResponse = {
    success: false,
    statusCode,
    message: statusCode >= 500 ? 'An internal error occurred. Please contact support.' : (err?.message || 'Bad Request'),
    error: err?.name || 'InternalServerError',
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    correlationId,
  };

  res.status(statusCode).json(clientResponse);
}
