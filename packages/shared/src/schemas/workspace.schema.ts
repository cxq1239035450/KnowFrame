/**
 * @file 企业工作空间契约
 * @description 工作空间沿用企业画像主键，切换目录只返回显示名称和状态，不向其他空间返回画像正文、任务或知识详情。
 */
import { z } from 'zod'
import { EnterpriseProfileStatus } from '../enums/enterprise.enum'

export const WORKSPACE_HEADER = 'X-Workspace-Id'
export const WorkspaceIdSchema = z.uuid()
export const WorkspaceSummarySchema = z.object({
  id: WorkspaceIdSchema,
  name: z.string().min(1),
  status: z.enum(EnterpriseProfileStatus),
})
export type WorkspaceSummary = z.infer<typeof WorkspaceSummarySchema>

export const WorkspaceDirectorySchema = z.object({
  items: z.array(WorkspaceSummarySchema),
  canCreate: z.boolean(),
})
export type WorkspaceDirectory = z.infer<typeof WorkspaceDirectorySchema>
