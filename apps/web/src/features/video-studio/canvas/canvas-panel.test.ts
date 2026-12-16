/**
 * @file 工作台操作面板状态测试
 * @description 验证流程步骤到面板视图的映射与面板分区归类。
 */
import { describe, expect, it } from 'vitest'
import { isProductionStage, panelSection, panelViewForStep } from './canvas-panel'

describe('canvas-panel', () => {
  it('流程步骤映射到面板视图，视频生成落在审核与优化', () => {
    expect(panelViewForStep('script')).toBe('script')
    expect(panelViewForStep('clips')).toBe('review')
    expect(panelViewForStep('edit')).toBeUndefined()
    expect(panelViewForStep('publish')).toBeUndefined()
  })

  it('视频生成的五个环节都归入视频生成分区', () => {
    for (const view of ['assets', 'story', 'materials', 'review', 'results'] as const) {
      expect(isProductionStage(view)).toBe(true)
      expect(panelSection(view)).toBe('clips')
    }
  })
})
