/**
 * @file 分镜草稿快照测试
 * @description 核验服务端基线、任务轮次、结构和枚举，恢复时只取可编辑内容，避免复用旧审核或付费重做标记；草稿按最新已保存内容跟随与重置。
 */
import { VIDEO_MAX_SHOTS, type VideoGeneration } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  type DraftSync,
  readProductionDraft,
  savedProductionDraft,
  syncProductionDraft,
  type ProductionDraft,
} from './production-draft'

const generation = {
  title: '产品亮点',
  script: '开箱演示',
  videoPrompt: '稳定推进',
  negativePrompt: null,
  durationSec: 8,
  attempt: 4,
  clipAudio: true,
  clipSplitMode: 'per_shot',
  clipGuideMode: 'reference',
  clipResolution: null,
  clipModel: null,
  shots: [{ startSec: 0, endSec: 8, caption: '开箱', visual: '展示包装' }],
  imageUrl: '/media?proof=temporary',
} as VideoGeneration
const engine = {
  id: 'sample',
  label: '离线',
  defaultResolution: '480P' as const,
  defaultModel: 'happywan-prime' as const,
}
const saved = savedProductionDraft(generation, engine)
const baseline = JSON.stringify([generation.attempt, saved])
const draft: ProductionDraft = {
  ...saved,
  script: { ...saved.script, title: '修改后的标题' },
  audio: false,
  modes: { guideMode: 'first_frame', splitMode: 'single' },
}
const snapshot = JSON.stringify({ baseline, draft })

describe('分镜制作草稿', () => {
  it('从当前任务构建基线，保留字幕和镜头文字，空字段与引擎默认值可用', () => {
    expect(saved).toEqual({
      script: {
        title: '产品亮点',
        script: '开箱演示',
        videoPrompt: '稳定推进',
        negativePrompt: '',
      },
      shots: [{ endSec: 8, caption: '开箱', visual: '展示包装' }],
      spec: { resolution: '480P', model: 'happywan-prime' },
      modes: { guideMode: 'reference', splitMode: 'per_shot' },
      audio: true,
    })
    const empty = savedProductionDraft(
      {
        ...generation,
        shots: [],
        title: null,
        script: null,
        videoPrompt: null,
        clipResolution: '1080P',
        clipModel: 'happywan',
      },
      engine,
    )
    expect(empty.shots).toEqual([{ endSec: 8, caption: '', visual: '' }])
    expect(empty.script).toEqual({ title: '', script: '', videoPrompt: '', negativePrompt: '' })
    expect(empty.spec).toEqual({ resolution: '1080P', model: 'happywan' })
  })

  it('仅恢复轮次和服务端内容都匹配的草稿', () => {
    expect(readProductionDraft(snapshot, baseline)).toEqual(draft)
    expect(readProductionDraft(snapshot, JSON.stringify([5, saved]))).toBeUndefined()
    for (const updated of [
      { ...generation, script: '新剧本' },
      { ...generation, shots: [{ ...generation.shots[0]!, caption: '不同字幕' }] },
      { ...generation, clipAudio: false },
    ]) {
      const current = JSON.stringify([updated.attempt, savedProductionDraft(updated, engine)])
      expect(readProductionDraft(snapshot, current)).toBeUndefined()
    }
  })

  it('不恢复签名链接、审核结果和付费重做标记', () => {
    const raw = JSON.stringify({
      baseline,
      draft: {
        ...draft,
        regenerateClipIds: ['old'],
        productionReviewCurrent: true,
        mediaUrl: '/media?proof=temporary',
        shots: draft.shots.map(s => ({ ...s, imageUrl: '/image?proof=temporary' })),
      },
    })
    expect(readProductionDraft(raw, baseline)).toEqual(draft)
    expect(snapshot).not.toContain('proof=')
  })

  it.each([null, '', '{bad', '[]', 'null', '{}', JSON.stringify({ baseline })])(
    '空或损坏的快照无效（%s）',
    raw => {
      expect(readProductionDraft(raw, baseline)).toBeUndefined()
    },
  )

  it.each([
    ['非法音频类型', { audio: 'true' }],
    ['缺失脚本字段', { script: { title: '标题' } }],
    ['空镜头列表', { shots: [] }],
    ['过多镜头', { shots: Array.from({ length: VIDEO_MAX_SHOTS + 1 }, () => draft.shots[0]) }],
    ['非法结束时间类型', { shots: [{ ...draft.shots[0], endSec: '4' }] }],
    ['未知画质', { spec: { ...draft.spec, resolution: '4K' } }],
    ['未知模型', { spec: { ...draft.spec, model: 'legacy' } }],
    ['未知引导方式', { modes: { ...draft.modes, guideMode: 'auto' } }],
    ['未知镜头模式', { modes: { ...draft.modes, splitMode: 'auto' } }],
  ] as const)('忽略%s的快照', (_label, change) => {
    const raw = JSON.stringify({ baseline, draft: { ...draft, ...change } })
    expect(readProductionDraft(raw, baseline)).toBeUndefined()
  })
})

it('草稿刷新保留关联和文件名，拒绝资源中的外部地址', () => {
  const resource = {
    name: '包装',
    kind: 'prop',
    imageId: 'e681b934-8bd9-469b-87fa-9ca48a37f660',
    fileName: '包装.png',
  }
  const restore = (item: unknown) =>
    readProductionDraft(
      JSON.stringify({
        baseline,
        draft: { ...draft, shots: draft.shots.map(s => ({ ...s, resources: [item] })) },
      }),
      baseline,
    )
  expect(restore(resource)?.shots[0]?.resources).toEqual([resource])
  expect(restore({ ...resource, imageUrl: '/media?proof=expired' })).toBeUndefined()
})
it('智能分组草稿保留手动段首，服务端重新分组或草稿标记非法时不恢复', () => {
  const shots = [4, 8].map((endSec, i) => ({
    startSec: i * 4,
    endSec,
    caption: '',
    visual: '开箱',
  }))
  const current = savedProductionDraft({ ...generation, clipSplitMode: 'smart', shots }, engine)
  const initial = JSON.stringify(current)
  const marked = {
    ...current,
    shots: current.shots.map((s, i) => (i === 1 ? { ...s, startNewGroup: true } : s)),
  }
  const raw = JSON.stringify({ baseline: initial, draft: marked })
  expect(readProductionDraft(raw, initial)).toEqual(marked)
  expect(readProductionDraft(raw, JSON.stringify(marked))).toBeUndefined()
  expect(
    readProductionDraft(raw.replace('"startNewGroup":true', '"startNewGroup":"yes"'), initial),
  ).toBeUndefined()
})

describe('草稿与已保存内容同步', () => {
  const edited: ProductionDraft = { ...saved, script: { ...saved.script, title: '本页修改' } }
  const latest: ProductionDraft = { ...saved, script: { ...saved.script, title: '他处保存' } }
  const state = (patch: Partial<DraftSync> = {}): DraftSync => ({
    value: edited,
    base: JSON.stringify(saved),
    following: false,
    resetting: false,
    ...patch,
  })

  it('已保存内容未变且没有重置请求时不变', () => {
    expect(syncProductionDraft(state(), saved)).toBeUndefined()
  })

  it('已保存内容变化时，未修改的草稿跟随，已修改的草稿保持', () => {
    expect(syncProductionDraft(state({ value: saved }), latest)).toMatchObject({
      value: latest,
      replaced: true,
    })
    expect(syncProductionDraft(state(), latest)).toMatchObject({
      value: edited,
      base: JSON.stringify(latest),
      replaced: false,
    })
  })

  it('冲突后已取到最新内容再选择载入，重置为最新内容而不是旧版本', () => {
    const fetched = syncProductionDraft(state(), latest)!
    const loaded = syncProductionDraft({ ...fetched, resetting: true, following: true }, latest)
    expect(loaded).toMatchObject({ value: latest, resetting: false, replaced: true })
  })

  it('重置时最新内容尚未取到，保持跟随，取到后改用最新内容', () => {
    const reset = syncProductionDraft(state({ resetting: true, following: true }), saved)!
    expect(reset).toMatchObject({ value: saved, following: true, replaced: true })
    expect(syncProductionDraft(reset, latest)).toMatchObject({
      value: latest,
      following: false,
      replaced: true,
    })
  })
})
