import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [ContentModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
