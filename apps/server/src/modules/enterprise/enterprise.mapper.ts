/**
 * @file 企业画像模块映射
 * @description 把企业画像实体显式转换为 shared 中的对外结构，时间统一转换为 ISO 8601 字符串，不向接口暴露实体。
 */
import type { EnterpriseProfile } from '@knowframe/shared'
import type { EnterpriseProfileEntity } from './entities/enterprise-profile.entity'

export function toEnterpriseProfileView(entity: EnterpriseProfileEntity): EnterpriseProfile {
  return {
    id: entity.id,
    website: entity.website,
    note: entity.note,
    status: entity.status,
    content: entity.content,
    error: entity.error,
    engine: entity.engine,
    revision: entity.revision,
    edited: entity.edited,
    candidateId: entity.candidateId,
    candidateRevision: entity.candidateRevision,
    topicId: entity.topicId,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
