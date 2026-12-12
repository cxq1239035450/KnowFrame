/**
 * @file 企业工作空间目录
 * @description 只有切换器、请求范围校验和定时派发允许直接查企业目录。按允许的企业过滤，仅输出名称、状态和主键。
 */
import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { WorkspaceDirectorySchema, type WorkspaceDirectory } from '@knowframe/shared'
import type { WorkspaceAccess } from './workspace-access'

@Injectable()
export class WorkspaceDirectoryService {
  constructor(private readonly database: DataSource) {}

  async listIds(access: WorkspaceAccess = '*'): Promise<string[]> {
    const rows: { id: string }[] = await this.database.query(
      'SELECT id FROM public.enterprise_profiles WHERE ($1::uuid[] IS NULL OR id = ANY($1)) ORDER BY id',
      [access === '*' ? null : access],
    )
    return rows.map(row => row.id)
  }

  async directory(access: WorkspaceAccess): Promise<WorkspaceDirectory> {
    const items: unknown = await this.database.query(
      `SELECT id, COALESCE(NULLIF(content->>'name', ''), website_host) AS name, status
       FROM public.enterprise_profiles WHERE ($1::uuid[] IS NULL OR id = ANY($1))
       ORDER BY created_at, id`,
      [access === '*' ? null : access],
    )
    return WorkspaceDirectorySchema.parse({ items, canCreate: access === '*' })
  }
}
