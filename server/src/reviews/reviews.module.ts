import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module.js';
import { TenantsModule } from '../tenants/tenants.module.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [ContentModule, TenantsModule],
  controllers: [ReviewsController],
  providers: [ReviewsService],
})
export class ReviewsModule {}
