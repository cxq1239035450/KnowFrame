/**
 * @file 企业归属校验
 * @description 任务创建、提交候选与检索统一使用当前工作空间。跨模块引用只通过工作空间视图验证可见性（软删除的目标视为不可见），不读取目标业务内容。
 */
import type { EntityManager } from 'typeorm'
import { BusinessException } from '@exceptions/business.exception'
import { currentWorkspaceId } from './workspace-context'

/** 工作空间优先于请求参数，显式指定其他企业时拒绝整个操作。 */
export function workspaceProfileId(requested?: string | null): string | null {
  const active = currentWorkspaceId()
  if (active && requested && requested.toLowerCase() !== active.toLowerCase()) {
    throw BusinessException.invalidState('企业与当前工作空间不一致，请切换工作空间后重试')
  }
  return active ?? requested ?? null
}

interface WorkspaceReference {
  table: string
  label: string
  softDelete?: boolean
}

const REFERENCES: Record<'topic' | 'socialVideo', WorkspaceReference> = {
  topic: { table: 'intel_topics', label: '行业采集配置', softDelete: true },
  socialVideo: { table: 'intel_social_videos', label: '爆款内容' },
}

/** 应在写文件、调用外部服务或入队之前执行，目标不可见时与不存在返回相同错误。 */
export async function assertWorkspaceReference(
  manager: EntityManager,
  kind: keyof typeof REFERENCES,
  id?: string | null,
): Promise<void> {
  if (!id || !currentWorkspaceId()) return
  const { table, label, softDelete } = REFERENCES[kind]
  const query = manager.createQueryBuilder().from(table, 'target').where('target.id = :id', { id })
  // 软删除的目标不能再被新数据引用，与不存在返回相同错误
  if (softDelete) query.andWhere('target.deleted_at IS NULL')
  const visible = await query.getExists()
  if (!visible) throw BusinessException.notFound(label, id)
}
