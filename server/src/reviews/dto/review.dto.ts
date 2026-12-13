import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PLATFORM_LANGUAGES } from '../../common/constants/languages.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ApproveDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  comment?: string;
}

/** PDF APR-2: rejection requires a reason. */
export class RejectDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1, { message: 'A rejection reason is required' }) @MaxLength(1000)
  reason: string;
}

/** A-6: revoking an approval requires a reason. */
export class RevokeDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1, { message: 'A revocation reason is required' }) @MaxLength(1000)
  reason: string;
}

export class QueueQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit = 10;

  @IsOptional() @IsIn(PLATFORM_LANGUAGES)
  language?: string;
}
