import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { Error as MongooseError } from 'mongoose';
import { safeErrorSummary } from '../logging/safe-error.js';
import { isDuplicateKeyError } from '../mongo-errors.js';

/**
 * Centralized error handling: HTTP exceptions keep their (safe) bodies; known
 * database errors map to 400/409; anything else is logged server-side and
 * returned as a generic 500 with no stack trace or internal detail. The log
 * line holds only an error id, the route and a message-free summary (R-1).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionsHandler');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      res.status(exception.getStatus()).json(typeof body === 'string' ? { statusCode: exception.getStatus(), message: body } : body);
      return;
    }
    if (isDuplicateKeyError(exception)) {
      res.status(HttpStatus.CONFLICT).json({ statusCode: 409, message: 'A record with these values already exists', error: 'Conflict' });
      return;
    }
    if (exception instanceof MongooseError.CastError || exception instanceof MongooseError.ValidationError) {
      res.status(HttpStatus.BAD_REQUEST).json({ statusCode: 400, message: 'Invalid input', error: 'Bad Request' });
      return;
    }
    // body-parser errors (malformed JSON, payload too large) carry a safe status.
    const status = (exception as { status?: number; type?: string })?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json({ statusCode: status, message: status === 413 ? 'Payload too large' : 'Invalid request body' });
      return;
    }
    const errorId = randomUUID();
    const req = host.switchToHttp().getRequest<Request>();
    // Route pattern (e.g. /api/contents/:id), never the query string or body.
    const route = (req.route as { path?: string } | undefined)?.path ?? req.path;
    this.logger.error(`Unhandled error ${errorId} on ${req.method} ${route}: ${safeErrorSummary(exception)}`);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Internal server error', errorId });
  }
}
