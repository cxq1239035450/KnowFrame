/**
 * @file 视频创作流程测试
 * @description 验证各步骤地址只携带任务编号，以及按任务字段推导的完成、可进入与缺失原因。
 */
import { describe, expect, it } from 'vitest'
import {
  publicationsUrl,
  type WorkflowProgress,
  videoWorkflowUrl,
  workflowSteps,
} from './video-workflow'

const task: WorkflowProgress = {
  id: 'g1',
  status: 'scripted',
  script: '脚本',
  videoPrompt: '提示词',
  edit: null,
  renderId: null,
}

const states = (steps: ReturnType<typeof workflowSteps>): string[] => steps.map(s => s.state)

describe('视频创作流程地址', () => {
  it('切换步骤始终保留当前任务，成片与发布默认打开成片列表', () => {
    expect(videoWorkflowUrl('script', 'g1')).toBe('/video-studio?generation=g1')
    expect(videoWorkflowUrl('clips', 'g1')).toBe('/video-production?generation=g1')
    expect(videoWorkflowUrl('edit', 'g1')).toBe('/video-editing?generation=g1')
    expect(videoWorkflowUrl('publish', 'g1')).toBe('/video-publishing?tab=videos&generation=g1')
  })
  it('没有选中任务时直接打开对应页面', () => {
    expect(videoWorkflowUrl('script')).toBe('/video-studio')
    expect(videoWorkflowUrl('clips')).toBe('/video-production')
    expect(videoWorkflowUrl('edit')).toBe('/video-editing')
  })
  it('发布记录按成片筛选并保留来源任务', () => {
    expect(publicationsUrl('r1', 'g1')).toBe(
      '/video-publishing?tab=publish&publishRender=r1&generation=g1',
    )
    expect(publicationsUrl('r1', null)).toBe('/video-publishing?tab=publish&publishRender=r1')
  })
  it('任务参数会被编码，不能注入其他参数', () => {
    expect(videoWorkflowUrl('script', 'g1&tab=rate')).toBe(
      '/video-studio?generation=g1%26tab%3Drate',
    )
  })
})

describe('流程步骤状态', () => {
  it('没有任务时只能进入脚本创作', () => {
    const steps = workflowSteps('clips')
    expect(states(steps)).toEqual(['todo', 'current', 'blocked', 'blocked'])
    expect(steps[0]?.url).toBe('/video-studio')
    expect(steps[2]?.reason).toBe('请先选择或新建一个任务')
  })
  it('脚本生成中时后续步骤说明缺少脚本', () => {
    const steps = workflowSteps('script', { ...task, status: 'scripting', script: null })
    expect(states(steps)).toEqual(['current', 'blocked', 'blocked', 'blocked'])
    expect(steps[1]?.reason).toBe('需要先完成脚本')
    expect(steps[1]?.url).toBeUndefined()
  })
  it('脚本完成后可以进入视频生成，剪辑仍缺镜头', () => {
    const steps = workflowSteps('script', task)
    expect(steps[0]).toMatchObject({ state: 'current', done: true })
    expect(steps[1]).toMatchObject({ state: 'todo', url: '/video-production?generation=g1' })
    expect(steps[2]).toMatchObject({ state: 'blocked', reason: '需要先生成镜头' })
    expect(steps[3]).toMatchObject({ state: 'blocked', reason: '需要先合成成片' })
  })
  it('镜头就绪后可以剪辑，已有成片后可以发布，发布后全部完成', () => {
    expect(states(workflowSteps('clips', { ...task, status: 'clips_ready' }))).toEqual([
      'done',
      'current',
      'todo',
      'blocked',
    ])
    const rendered = { ...task, status: 'rendered' as const, renderId: 'r1' }
    expect(states(workflowSteps('edit', rendered))).toEqual(['done', 'done', 'current', 'todo'])
    expect(states(workflowSteps('script', rendered, true))).toEqual([
      'current',
      'done',
      'done',
      'done',
    ])
  })
  it('旧成片没有完整脚本时仍可打开剪辑与发布', () => {
    const legacy = { ...task, status: 'rendered' as const, videoPrompt: null, renderId: 'r1' }
    expect(states(workflowSteps('publish', legacy))).toEqual(['todo', 'done', 'done', 'current'])
  })
})
