import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Public } from '../common/decorators/auth.decorators.js';
import { getReplicaSetName } from '../database/replica-set.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  @ApiOperation({ summary: 'Liveness: the API process is running' })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: database reachable and transactions supported' })
  async ready() {
    try {
      await this.connection.db?.admin().ping();
      const replicaSet = await getReplicaSetName(this.connection);
      if (!replicaSet) {
        throw new Error('not a replica set');
      }
      return { status: 'ok', database: 'up', replicaSet, transactions: true };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'unavailable',
        transactions: false,
      });
    }
  }
}
