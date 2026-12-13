import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { SYSTEM_SCHEDULER_ACTOR } from '../audit/audit.service.js';
import { safeErrorSummary } from '../common/logging/safe-error.js';
import type { AppConfig } from '../config/app-config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { PublishingService } from './publishing.service.js';
import { Schedule } from './schemas/schedule.schema.js';

export const STALE_CLAIM_MS = 5 * 60 * 1000;
const MAX_PER_RUN = 100;
const INTERVAL_NAME = 'scheduled-publishing';

export interface SchedulerRunResult {
  reset: number;
  processed: { scheduleId: string; status: string; skipReason?: string | null }[];
}

/**
 * Background worker for scheduled publishing (PDF PUB-2, A-25), running inside
 * the API process via @nestjs/schedule — no external queue.
 * Duplicate protection: (1) an in-process re-entrancy flag for overlapping
 * ticks; (2) an atomic `pending → processing` claim so two workers never
 * process the same schedule; (3) the idempotent conditional publish.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SchedulerService.name);
  private running = false;

  constructor(
    @InjectModel(Schedule.name) private readonly scheduleModel: Model<Schedule>,
    private readonly publishing: PublishingService,
    private readonly registry: SchedulerRegistry,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    if (this.config.schedulerIntervalMs <= 0) {
      this.logger.log('Scheduled-publishing worker disabled (SCHEDULER_INTERVAL_MS=0)');
      return;
    }
    const handle = setInterval(() => void this.tick(), this.config.schedulerIntervalMs);
    this.registry.addInterval(INTERVAL_NAME, handle);
    this.logger.log(`Scheduled-publishing worker every ${this.config.schedulerIntervalMs} ms`);
  }

  onApplicationShutdown() {
    if (this.registry.doesExist('interval', INTERVAL_NAME)) this.registry.deleteInterval(INTERVAL_NAME);
  }

  private async tick() {
    if (this.running) return; // re-entrancy guard within this process
    this.running = true;
    try {
      const result = await this.processDueSchedules();
      if (result.processed.length || result.reset) this.logger.log(`Processed ${result.processed.length} schedule(s), reset ${result.reset}`);
    } catch (error) {
      this.logger.error(`Scheduled-publishing run failed: ${safeErrorSummary(error)}`);
    } finally {
      this.running = false;
    }
  }

  /** Public so tests (and operators) can trigger one run deterministically. */
  async processDueSchedules(now: Date = new Date()): Promise<SchedulerRunResult> {
    // Recover claims abandoned by a crashed run (A-25).
    const reset = await this.scheduleModel.updateMany(
      { status: 'processing', claimedAt: { $lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
      { $set: { status: 'pending', claimedAt: null } },
    );

    const processed: SchedulerRunResult['processed'] = [];
    for (let i = 0; i < MAX_PER_RUN; i++) {
      const claimedAt = new Date();
      // Atomic claim: only one worker can move a given schedule to processing.
      const claimed = await this.scheduleModel
        .findOneAndUpdate(
          { status: 'pending', scheduledAt: { $lte: now } },
          { $set: { status: 'processing', claimedAt } },
          { sort: { scheduledAt: 1 }, returnDocument: 'after' },
        )
        .lean();
      if (!claimed) break;
      try {
        const result = await this.publishing.completeClaimedSchedule(claimed._id as Types.ObjectId, claimedAt, SYSTEM_SCHEDULER_ACTOR);
        processed.push({ scheduleId: String(claimed._id), status: result.status, skipReason: 'skipReason' in result ? result.skipReason : null });
      } catch (error) {
        // Left in `processing`; the stale-claim reset retries it later. The publish rolled back.
        this.logger.error(`Schedule ${String(claimed._id)} failed: ${safeErrorSummary(error)}`);
        processed.push({ scheduleId: String(claimed._id), status: 'error' });
      }
    }
    return { reset: reset.modifiedCount, processed };
  }
}
