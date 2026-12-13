import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { ClientSession, Connection } from 'mongoose';

/**
 * Runs a unit of work in a MongoDB transaction.
 * Business state changes and their mandatory audit/history writes must all go
 * through here, passing `session` to every write (see docs/architecture.md §7).
 * Mongoose's `connection.transaction()` retries transient errors automatically.
 */
@Injectable()
export class TransactionService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  run<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.connection.transaction(work);
  }
}
