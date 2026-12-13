import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ContentModule } from '../content/content.module.js';
import { PublishingController } from './publishing.controller.js';
import { PublishingService } from './publishing.service.js';
import { SchedulerService } from './scheduler.service.js';
import { PublicationHistory, PublicationHistorySchema } from './schemas/publication-history.schema.js';

@Module({
  imports: [ContentModule, MongooseModule.forFeature([{ name: PublicationHistory.name, schema: PublicationHistorySchema }])],
  controllers: [PublishingController],
  providers: [PublishingService, SchedulerService],
  exports: [PublishingService, SchedulerService],
})
export class PublishingModule {}
