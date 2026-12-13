import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PLATFORM_LANGUAGES } from '../../common/constants/languages.js';
import { CONTENT_STATUSES, CONTENT_TYPES, SLUG_PATTERN, type ContentStatus, type ContentType } from '../content.constants.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const slug = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const SLUG_MSG = 'slug must be lowercase kebab-case (letters, numbers, hyphens)';

/** Tenant and creator come from the request context, never from the body. */
export class CreateContentDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200)
  title: string;

  @ApiProperty({ example: 'hello-world' }) @Transform(slug) @IsString() @MaxLength(120) @Matches(SLUG_PATTERN, { message: SLUG_MSG })
  slug: string;

  @ApiProperty({ description: 'Body / description' }) @IsString() @MinLength(1) @MaxLength(100_000)
  body: string;

  @ApiProperty({ enum: CONTENT_TYPES }) @IsIn(CONTENT_TYPES)
  contentType: ContentType;

  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100)
  category: string;

  @ApiProperty({ enum: PLATFORM_LANGUAGES }) @IsIn(PLATFORM_LANGUAGES)
  language: string;
}

/** Language is fixed per variant; use translations for another language. */
export class UpdateContentDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200)
  title?: string;

  @ApiPropertyOptional() @IsOptional() @Transform(slug) @IsString() @MaxLength(120) @Matches(SLUG_PATTERN, { message: SLUG_MSG })
  slug?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(100_000)
  body?: string;

  @ApiPropertyOptional({ enum: CONTENT_TYPES }) @IsOptional() @IsIn(CONTENT_TYPES)
  contentType?: ContentType;

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100)
  category?: string;
}

export class CreateTranslationDto {
  @ApiProperty({ enum: PLATFORM_LANGUAGES }) @IsIn(PLATFORM_LANGUAGES)
  language: string;

  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200)
  title: string;

  @ApiProperty() @Transform(slug) @IsString() @MaxLength(120) @Matches(SLUG_PATTERN, { message: SLUG_MSG })
  slug: string;

  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100_000)
  body: string;

  @ApiPropertyOptional({ enum: CONTENT_TYPES, description: 'Defaults to the source variant' }) @IsOptional() @IsIn(CONTENT_TYPES)
  contentType?: ContentType;

  @ApiPropertyOptional({ description: 'Defaults to the source variant' }) @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100)
  category?: string;
}

export const SORT_FIELDS = ['updatedAt', 'createdAt', 'title'] as const;

export class ListContentQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit = 10;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsIn(CONTENT_STATUSES)
  status?: ContentStatus;

  @IsOptional() @IsIn(PLATFORM_LANGUAGES)
  language?: string;

  @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean()
  live?: boolean;

  @IsOptional() @IsIn(CONTENT_TYPES)
  contentType?: ContentType;

  @IsOptional() @IsString() @MaxLength(100)
  category?: string;

  @IsOptional() @IsIn(SORT_FIELDS)
  sortBy: (typeof SORT_FIELDS)[number] = 'updatedAt';

  @IsOptional() @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
