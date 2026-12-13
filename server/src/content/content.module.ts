import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TenantsModule } from '../tenants/tenants.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';
import { ContentVersion, ContentVersionSchema } from './schemas/content-version.schema.js';
import { Content, ContentSchema } from './schemas/content.schema.js';
import { Schedule, ScheduleSchema } from '../publishing/schemas/schedule.schema.js';

@Module({
  imports: [
    TenantsModule,
    MongooseModule.forFeature([
      { name: Content.name, schema: ContentSchema },
      { name: ContentVersion.name, schema: ContentVersionSchema },
      { name: Schedule.name, schema: ScheduleSchema },
    ]),
  ],
  controllers: [ContentController],
  providers: [ContentService],
  exports: [ContentService, MongooseModule],
})
export class ContentModule {}
