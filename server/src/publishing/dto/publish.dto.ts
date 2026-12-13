import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import { PLATFORM_LANGUAGES } from '../../common/constants/languages.js';
import { SCHEDULE_STATUSES } from '../schemas/schedule.schema.js';

export class PublishDto {
  @ApiProperty({ description: 'The exact approved version to publish' }) @IsMongoId()
  versionId: string;
}

export class ScheduleDto {
  @ApiProperty({ description: 'The exact approved version to publish' }) @IsMongoId()
  versionId: string;

  /** A-23: ISO-8601 with offset; stored in UTC; must be in the future. */
  @ApiProperty({ example: '2027-01-01T09:00:00Z' })
  @IsISO8601({ strict: true, strictSeparator: true })
  scheduledAt: string;
}

export class ScheduleListQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit = 20;

  @ApiPropertyOptional({ enum: SCHEDULE_STATUSES }) @IsOptional() @IsIn(SCHEDULE_STATUSES)
  status?: (typeof SCHEDULE_STATUSES)[number];

  @IsOptional() @IsIn(PLATFORM_LANGUAGES)
  language?: string;
}

export class HistoryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit = 20;

  @IsOptional() @IsIn(PLATFORM_LANGUAGES)
  language?: string;
}
