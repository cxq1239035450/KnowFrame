/**
 * @file 视频制作流程路由测试
 * @description 验证跨步骤时保留任务、返回脚本标签和未选择任务时的默认地址。
 */
import { describe, expect, it } from 'vitest'
import { videoWorkflowUrl } from './video-workflow'

describe('视频制作流程', () => {
  it('切换步骤始终保留当前任务，返回工作室打开素材与脚本', () => {
    expect(videoWorkflowUrl('script', 'g1')).toBe('/video-studio?tab=generate&generation=g1')
    expect(videoWorkflowUrl('clips', 'g1')).toBe('/video-production?generation=g1')
    expect(videoWorkflowUrl('edit', 'g1')).toBe('/video-editing?generation=g1')
  })
  it('没有选中任务时直接打开对应的工作区', () => {
    expect(videoWorkflowUrl('script')).toBe('/video-studio?tab=generate')
    expect(videoWorkflowUrl('clips')).toBe('/video-production')
    expect(videoWorkflowUrl('edit')).toBe('/video-editing')
  })
  it('任务参数不能覆盖目标标签', () => {
    expect(videoWorkflowUrl('script', 'g1&tab=rate')).toBe(
      '/video-studio?tab=generate&generation=g1%26tab%3Drate',
    )
  })
})
