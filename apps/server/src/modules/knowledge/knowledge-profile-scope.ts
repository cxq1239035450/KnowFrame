/**
 * @file 知识库企业归属筛选
 * @description 条目和入库候选统一按当前工作空间限制企业，不将历史未归属的资料视为跨企业共享。
 */
import type { FindOptionsWhere } from 'typeorm'
import { workspaceProfileId } from '@common/workspace/workspace-owner'

export function scopeToProfile<T extends { profileId: string | null }>(
  where: FindOptionsWhere<T>,
  requested?: string | null,
): FindOptionsWhere<T> {
  const profileId = workspaceProfileId(requested)
  return profileId ? ({ ...where, profileId } as FindOptionsWhere<T>) : where
}
