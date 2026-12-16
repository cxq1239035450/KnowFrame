/**
 * @file 视频创作流程跳转测试
 * @description 验证默认跳转地址：发布带成片时定位到发布记录，其他步骤沿用流程地址。
 */
import { describe, expect, it } from 'vitest'
import { workflowTargetUrl } from './workflow-navigation'

describe('workflowTargetUrl', () => {
  it('进入剪辑沿用流程地址', () => {
    expect(workflowTargetUrl({ step: 'edit', generationId: 'g1' })).toBe(
      '/video-editing?generation=g1',
    )
  })

  it('发布带成片时定位到该成片的发布记录', () => {
    expect(workflowTargetUrl({ step: 'publish', generationId: 'g1', renderId: 'r1' })).toBe(
      '/video-publishing?tab=publish&publishRender=r1&generation=g1',
    )
  })

  it('发布不带成片时打开成片列表', () => {
    expect(workflowTargetUrl({ step: 'publish', generationId: 'g1' })).toBe(
      '/video-publishing?tab=videos&generation=g1',
    )
  })
})
