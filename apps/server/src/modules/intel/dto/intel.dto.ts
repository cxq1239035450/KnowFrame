/**
 * @file 情报 DTO
 * @description 基于共享 schema 生成情报资料、采集批次、行业采集配置、爆款内容、用户画像与定时采集状态接口的请求与响应 DTO。
 */
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import {
  AudiencePersonaListQuerySchema,
  AudiencePersonaSchema,
  CreateAudiencePersonaRequestSchema,
  CreateIntelCollectionRequestSchema,
  CreateSocialCollectionRequestSchema,
  CreateIntelTopicRequestSchema,
  IntelCollectionListQuerySchema,
  IntelCollectionSchema,
  IntelItemSchema,
  IntelListQuerySchema,
  IntelScheduleSchema,
  IntelTopicListQuerySchema,
  IntelTopicSchema,
  IntelTopicUsageSchema,
  pageResultSchema,
  SocialVideoListQuerySchema,
  SocialVideoSchema,
  UpdateIntelTopicRequestSchema,
} from '@knowframe/shared'

export class IntelListQueryDto extends createZodDto(IntelListQuerySchema) {}

export class IntelItemPageDto extends createZodDto(pageResultSchema(IntelItemSchema)) {}

export class IntelCollectionListQueryDto extends createZodDto(IntelCollectionListQuerySchema) {}

export class CreateIntelCollectionRequestDto extends createZodDto(
  CreateIntelCollectionRequestSchema,
) {}

export class CreateSocialCollectionRequestDto extends createZodDto(
  CreateSocialCollectionRequestSchema,
) {}

export class IntelCollectionDto extends createZodDto(IntelCollectionSchema) {}

export class IntelCollectionPageDto extends createZodDto(pageResultSchema(IntelCollectionSchema)) {}

export class IntelTopicListQueryDto extends createZodDto(IntelTopicListQuerySchema) {}

export class CreateIntelTopicRequestDto extends createZodDto(CreateIntelTopicRequestSchema) {}

export const IntelTopicProfileParamSchema = z.object({ profileId: z.uuid() })

export class IntelTopicProfileParamDto extends createZodDto(IntelTopicProfileParamSchema) {}

export class UpdateIntelTopicRequestDto extends createZodDto(UpdateIntelTopicRequestSchema) {}

export class IntelTopicDto extends createZodDto(IntelTopicSchema) {}

export class IntelTopicPageDto extends createZodDto(pageResultSchema(IntelTopicSchema)) {}

export class IntelTopicUsageDto extends createZodDto(IntelTopicUsageSchema) {}

export class SocialVideoListQueryDto extends createZodDto(SocialVideoListQuerySchema) {}

export class SocialVideoDto extends createZodDto(SocialVideoSchema) {}

export class SocialVideoPageDto extends createZodDto(pageResultSchema(SocialVideoSchema)) {}

export class AudiencePersonaListQueryDto extends createZodDto(AudiencePersonaListQuerySchema) {}

export class CreateAudiencePersonaRequestDto extends createZodDto(
  CreateAudiencePersonaRequestSchema,
) {}

export class AudiencePersonaDto extends createZodDto(AudiencePersonaSchema) {}

export class AudiencePersonaPageDto extends createZodDto(pageResultSchema(AudiencePersonaSchema)) {}

export class IntelScheduleDto extends createZodDto(IntelScheduleSchema) {}
