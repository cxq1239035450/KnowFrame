/**
 * @file 审核经验 DTO
 * @description 基于共享 schema 定义生成前审核建议处理状态的读写，以及审核经验整理概况、整理记录与分页列表的校验和 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  UpdateVideoReviewSuggestionsSchema,
  VideoReviewLessonOverviewSchema,
  VideoReviewLessonRunPageSchema,
  VideoReviewLessonRunQuerySchema,
  VideoReviewLessonRunSchema,
  VideoReviewSuggestionStatesSchema,
} from '@knowframe/shared'

export class UpdateVideoReviewSuggestionsRequestDto extends createZodDto(
  UpdateVideoReviewSuggestionsSchema,
) {}

export class VideoReviewSuggestionStatesDto extends createZodDto(
  VideoReviewSuggestionStatesSchema,
) {}

export class VideoReviewLessonOverviewDto extends createZodDto(VideoReviewLessonOverviewSchema) {}

export class VideoReviewLessonRunDto extends createZodDto(VideoReviewLessonRunSchema) {}

export class VideoReviewLessonRunQueryDto extends createZodDto(VideoReviewLessonRunQuerySchema) {}

export class VideoReviewLessonRunPageDto extends createZodDto(VideoReviewLessonRunPageSchema) {}
