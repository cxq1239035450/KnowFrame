/**
 * @file 镜头制作步骤导航测试
 * @description 确保送审更新任务轮次后停在审核页、审核过期时不因旧成片跳到结果页（生成运行中除外），并按素材及分镜的实际状态引导用户解决阻塞。
 */
import { describe, expect, it } from 'vitest'
import { initialProductionStage, productionBlock, type Prerequisites } from './production-stage'

const task: Parameters<typeof initialProductionStage>[0] = {
  status: 'scripted',
  failedStage: null,
  productViewsConfirmed: true,
  productionReviewCurrent: false,
  running: false,
}
const ready: Prerequisites = {
  assetsPending: false,
  assetsError: false,
  sheetRunning: false,
  sheetAvailable: true,
  confirmed: true,
}

describe('镜头制作续作', () => {
  it('送审后直接显示审核进度，旧成片不会盖住重新送审的进度', () => {
    expect(initialProductionStage(task, true)).toBe('review')
    expect(initialProductionStage({ ...task, status: 'rendered' }, true)).toBe('review')
    expect(initialProductionStage({ ...task, productionReviewCurrent: true }, false)).toBe('review')
  })
  it('根据准备程度定位可继续的步骤，原脚本自动审核不阻碍准备设定图', () => {
    expect(initialProductionStage({ ...task, productViewsConfirmed: false }, true)).toBe('assets')
    expect(initialProductionStage(task, false)).toBe('story')
    const reviewed = { ...task, productionReviewCurrent: true }
    expect(initialProductionStage({ ...reviewed, status: 'clips_ready' }, false)).toBe('results')
    expect(
      initialProductionStage({ ...reviewed, status: 'failed', failedStage: 'video' }, false),
    ).toBe('results')
  })
  it('审核过期时旧成片不会盖住审核环节，生成或合成运行中仍看进度', () => {
    expect(initialProductionStage({ ...task, status: 'rendered' }, false)).toBe('review')
    expect(initialProductionStage({ ...task, status: 'clips_ready' }, false)).toBe('review')
    expect(
      initialProductionStage({ ...task, status: 'failed', failedStage: 'compose' }, false),
    ).toBe('review')
    expect(initialProductionStage({ ...task, status: 'rendering', running: true }, false)).toBe(
      'results',
    )
    expect(initialProductionStage({ ...task, status: 'composing', running: true }, false)).toBe(
      'results',
    )
    expect(
      initialProductionStage({ ...task, status: 'rendered', productViewsConfirmed: false }, false),
    ).toBe('results')
  })
  it('材料未就绪时先处理材料，材料齐全后再处理时间轴冲突', () => {
    for (const patch of [
      { assetsError: true },
      { assetsPending: true },
      { sheetRunning: true },
      { sheetAvailable: false },
      { confirmed: false },
    ]) {
      expect(productionBlock({ ...ready, ...patch, invalid: '时间冲突' })?.stage).toBe('assets')
    }
    expect(productionBlock({ ...ready, invalid: '时间冲突' })).toEqual({
      stage: 'story',
      reason: '时间冲突',
    })
    expect(productionBlock(ready)).toBeUndefined()
    expect(
      productionBlock({ ...ready, sheetAvailable: false, sheetSkipped: true, confirmed: true }),
    ).toBeUndefined()
  })
})
