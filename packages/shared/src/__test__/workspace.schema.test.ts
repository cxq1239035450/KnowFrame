/**
 * @file 企业工作空间契约测试
 * @description 校验企业目录仅包含切换所需字段，不接受无效的企业标识、状态或权限。
 */
import { expect, it } from 'vitest'
import { WorkspaceDirectorySchema, WorkspaceIdSchema } from '../schemas/workspace.schema'

const item = {id:'11223344-1000-4000-8000-000000000000',name:'样例企业',status:'completed'}

it('目录忽略无关的企业详情', () => {
  const data = WorkspaceDirectorySchema.parse({ items: [{ ...item, content: '正文' }], canCreate: false })
  expect(data.items).toEqual([item])
})

it('企业主键和权限必须有效', () => {
  expect(WorkspaceIdSchema.safeParse('all').success).toBe(false)
  expect(WorkspaceDirectorySchema.safeParse({items:[{...item, status:'invalid'}],canCreate:false}).success).toBe(false)
  expect(WorkspaceDirectorySchema.safeParse({items:[item],canCreate:1}).success).toBe(false)
})
