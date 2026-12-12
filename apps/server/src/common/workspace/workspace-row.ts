/**
 * @file 企业工作空间归属列
 * @description 仅供尚无企业归属列的实体继承。由数据库根据当前连接的工作空间赋值，接口输入、普通更新不得改写归属。
 */
import { Column, ForeignKey, Index } from 'typeorm'

export abstract class WorkspaceRow {
  @Index()
  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({
    type: 'uuid',
    nullable: true,
    default: () => 'kf_workspace.current_id()',
    select: false,
    insert: false,
    update: false,
    comment: '企业工作空间 ID，历史归属未确认时为空',
  })
  workspaceId?: string | null
}
