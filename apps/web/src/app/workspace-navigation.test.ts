/**
 * @file 工作空间导航测试
 * @description 验证切换企业后保留功能级入口，不复用其他企业的详情、草稿、创建操作或筛选参数。
 */
import { expect, it } from 'vitest'
import { workspaceDestination } from './workspace-navigation'

it.each([
  ['/knowledge', '?tab=graph&profileId=old&kind=work', '/knowledge?tab=graph'],
  ['/knowledge-approvals', '?candidate=old&profile=previous', '/knowledge-approvals'],
  ['/agent-calls', '?call=old&subjectId=previous', '/agent-calls'],
  ['/intel', '?tab=collections&collection=old', '/intel?tab=collections'],
  ['/video-publishing', '?tab=publish&publishRender=old', '/video-publishing?tab=publish'],
  ['/video-publishing', '?tab=videos&generation=old', '/video-publishing?tab=videos'],
  ['/video-studio', '?generation=old&tasks=1', '/video-studio'],
  ['/video-editing', '?generation=old', '/video-editing'],
  ['/enterprise', '?profile=old&create=1', '/enterprise'],
  ['/', '?conversation=old', '/'],
  ['//external.invalid', '?other=old', '/'],
])('切换工作空间清理 %s%s', (pathname, search, expected) => {
  expect(workspaceDestination({ pathname, search })).toBe(expected)
})
