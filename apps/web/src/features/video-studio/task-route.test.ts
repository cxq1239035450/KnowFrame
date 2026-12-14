/**
 * @file 视频任务续作入口测试
 * @description 旧成片和剪辑不能掩盖新步骤的进度与恢复入口，历史成果可独立打开，脚本完成后按素材和审核进度继续。
 */
import { describe, expect, it } from 'vitest'
import {
  editingNextAction,
  scriptNextAction,
  scriptNextHint,
  scriptNextLabel,
  taskRoute,
  taskTitle,
} from './task-route'

type Task = Parameters<typeof taskRoute>[0]
const task: Task = {
  status: 'scripted',
  failedStage: null,
  running: false,
  interrupted: false,
  edit: null,
  renderId: null,
  script: '脚本',
  videoPrompt: '镜头提示',
  productViewsConfirmed: false,
  productionReviewCurrent: false,
}
const oldResult: Task = {
  ...task,
  status: 'rendered',
  renderId: '00000000-0000-4000-8000-000000000001',
  edit: {
    clipIds: ['00000000-0000-4000-8000-000000000002'],
    captions: [],
    captionsEnabled: false,
    keepAudio: false,
  },
  productViewsConfirmed: true,
  productionReviewCurrent: true,
}

describe('视频任务续作', () => {
  it.each([
    ['scripting', 'script', '脚本进度', '检查脚本'],
    ['rendering', 'clips', '镜头进度', '检查镜头'],
    ['composing', 'edit', '合成进度', '重试合成'],
  ] as const)('保留旧成片时，%s 运行中或中断仍进入当前步骤', (status, step, progress, recovery) => {
    expect(taskRoute({ ...oldResult, status, running: true })).toEqual({ step, label: progress })
    expect(taskRoute({ ...oldResult, status, interrupted: true })).toEqual({
      step,
      label: recovery,
    })
  })

  it.each([
    ['script', 'script', '检查脚本'],
    ['video', 'clips', '检查镜头'],
    ['compose', 'edit', '重试合成'],
  ] as const)('保留旧成片时，%s 失败优先进入对应恢复页', (failedStage, step, label) => {
    expect(taskRoute({ ...oldResult, status: 'failed', failedStage })).toEqual({ step, label })
  })

  it('新脚本完成时沿用当前素材和审核进度，不把旧成片当作最新结果', () => {
    const updated: Task = { ...oldResult, status: 'scripted', productionReviewCurrent: false }
    expect(taskRoute({ ...updated, productViewsConfirmed: false })).toEqual({
      step: 'clips',
      label: '准备素材',
    })
    expect(taskRoute(updated)).toEqual({ step: 'clips', label: '编辑分镜' })
    expect(taskRoute({ ...updated, productionReviewCurrent: true })).toEqual({
      step: 'clips',
      label: '生成镜头',
    })
  })

  it('缺少旧脚本或提示词的成片仍能预览，镜头就绪时可以继续剪辑', () => {
    for (const fields of [
      { script: null },
      { videoPrompt: null },
      { script: null, videoPrompt: null },
    ]) {
      expect(taskRoute({ ...oldResult, ...fields, edit: null })).toEqual({
        step: 'edit',
        label: '预览成片',
      })
      expect(taskRoute({ ...oldResult, ...fields, status: 'clips_ready' })).toEqual({
        step: 'edit',
        label: '继续剪辑',
      })
    }
  })

  it('没有脚本或成果的新任务返回脚本页，不允许跳过准备步骤', () => {
    expect(taskRoute({ ...task, status: 'pending', script: null, videoPrompt: null }).step).toBe(
      'script',
    )
    expect(taskRoute({ ...task, videoPrompt: null }).step).toBe('script')
    expect(taskRoute({ ...task, status: 'rendered' }).step).toBe('clips')
    expect(taskRoute({ ...task, status: 'clips_ready' }).step).toBe('clips')
  })
})

describe('脚本创作页下一步', () => {
  it('脚本生成中或未完成时不可进入视频生成', () => {
    expect(
      scriptNextAction({ ...task, status: 'scripting', running: true, script: null }),
    ).toMatchObject({ label: '脚本生成中…', disabled: true })
    expect(
      scriptNextAction({ ...task, status: 'failed', failedStage: 'script', script: null }),
    ).toMatchObject({ label: '进入视频生成', disabled: true, reason: '脚本完成后可以进入视频生成' })
  })
  it('脚本完成后只跳转到视频生成，不提交生成', () => {
    expect(scriptNextAction(task)).toEqual({ label: '进入视频生成', step: 'clips' })
    expect(scriptNextAction(oldResult)).toEqual({ label: '进入视频生成', step: 'clips' })
  })
  it('镜头生成中或失败时说明要去看进度或检查失败片段', () => {
    expect(scriptNextLabel({ ...task, status: 'rendering', running: true })).toBe('查看生成进度')
    expect(scriptNextLabel({ ...task, status: 'failed', failedStage: 'video' })).toBe(
      '检查失败片段',
    )
  })
})

describe('进入视频生成前的说明', () => {
  it('按素材与审核进度说明下一步，并强调不会提交付费生成', () => {
    const base = { productionReviewCurrent: false, productViewsConfirmed: false } as const
    const hint = scriptNextHint({ ...base, contentTemplate: 'free' })
    expect(hint).toContain('确认产品三视图')
    expect(hint).toContain('进入页面不会提交付费生成')
    expect(
      scriptNextHint({ ...base, productViewsConfirmed: true, contentTemplate: 'free' }),
    ).toContain('确认参考图')
    expect(
      scriptNextHint({ ...base, productionReviewCurrent: true, contentTemplate: 'free' }),
    ).toContain('核对生成计划')
  })
})

describe('视频剪辑页下一步', () => {
  it('合成中禁用并显示进度，没有成片时说明需要先合成', () => {
    expect(editingNextAction({ status: 'composing', running: true, renderId: 'r' })).toMatchObject({
      label: '合成中…',
      disabled: true,
    })
    expect(
      editingNextAction({ status: 'clips_ready', running: false, renderId: null }),
    ).toMatchObject({ label: '查看成片与发布', disabled: true })
  })
  it('已有成片时前往成片与发布', () => {
    expect(editingNextAction({ status: 'rendered', running: false, renderId: 'r' })).toEqual({
      label: '查看成片与发布',
      step: 'publish',
    })
  })
})

describe('视频任务名称', () => {
  it('优先使用标题，空标题使用最多六十字的文案，图片任务使用占位名', () => {
    expect(taskTitle({ title: '  新标题 ', inputText: '正文' })).toBe('新标题')
    expect(taskTitle({ title: ' ', inputText: ' ' + '文'.repeat(80) })).toBe('文'.repeat(60))
    expect(taskTitle({ title: null, inputText: null })).toBe('未命名任务')
  })
})
