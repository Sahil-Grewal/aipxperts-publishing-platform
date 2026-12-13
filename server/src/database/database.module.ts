import { Global, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { loadAppConfig } from '../config/app-config.js';
import { getReplicaSetName } from './replica-set.js';
import { TransactionService } from './transaction.service.js';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: () => ({ uri: loadAppConfig().mongodbUri }),
    }),
  ],
  providers: [TransactionService],
  exports: [TransactionService],
})
export class DatabaseModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(DatabaseModule.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Transactions are mandatory, so refuse to start without a replica set. */
  async onApplicationBootstrap(): Promise<void> {
    const setName = await getReplicaSetName(this.connection);
    if (!setName) {
      throw new Error(
        'MongoDB is not running as a replica set; transactions are required. ' +
          'Start mongod with --replSet (see README / docker-compose.yml).',
      );
    }
    this.logger.log(`Connected to MongoDB replica set "${setName}"`);
  }
}
