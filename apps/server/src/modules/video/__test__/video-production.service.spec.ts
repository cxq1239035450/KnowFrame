/**
 * @file 视频制作服务测试
 * @description 使用 mock 适配器验证完整制作流程的产物、存储 key 约定、引用传递与返工提示词。
 */
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { MockTtsAdapter } from '@integrations/tts/adapters/mock.adapter'
import { MockVideoGenAdapter } from '@integrations/video-gen/adapters/mock.adapter'
import { VideoProductionService, storagePrefixOf } from '../production/video-production.service'
import { REWORK_MARKER } from '../script/script-prompt'

describe('VideoProductionService', () => {
  const material = {
    entryId: '6f1c2a51-4f0a-4c39-9b1b-0e6a7f9f0001',
    version: 1,
    title: '行业资料',
    excerpt: '摘要',
    score: 0.9,
    citation: { entryId: '6f1c2a51-4f0a-4c39-9b1b-0e6a7f9f0001', version: 1, title: '行业资料', sourceUrl: null },
  }
  let llm: MockLlmAdapter
  let storage: MockStorageAdapter
  let service: VideoProductionService

  beforeEach(() => {
    llm = new MockLlmAdapter()
    storage = new MockStorageAdapter()
    service = new VideoProductionService(llm, new MockVideoGenAdapter(), new MockTtsAdapter(), storage)
  })

  it('产出完整交付物，产物按任务与轮次存储，并保留资料引用', async () => {
    const deliverable = await service.produce({
      taskId: 'task-1',
      round: 0,
      requirement: '新品介绍',
      materials: [material],
      issues: [],
    })
    const prefix = storagePrefixOf('task-1', 0)

    expect(deliverable.storyboard.length).toBeGreaterThan(0)
    expect(deliverable.shotKeys).toHaveLength(deliverable.storyboard.length)
    expect(deliverable.shotKeys.every(key => key.startsWith(`${prefix}/shots/`))).toBe(true)
    expect(deliverable.videoKey).toBe(`${prefix}/final.manifest.json`)
    expect(await storage.get(deliverable.videoKey)).not.toBeNull()
    expect(await storage.get(deliverable.voiceoverKey)).not.toBeNull()
    expect(deliverable.citations).toEqual([material.citation])
    expect(deliverable.qc.passed).toBe(true)
  })

  it('返工时把审核问题写入提示词', async () => {
    const spy = jest.spyOn(llm, 'generateText')
    const deliverable = await service.produce({
      taskId: 'task-1',
      round: 1,
      requirement: '新品介绍',
      materials: [],
      issues: ['字幕与配音不同步'],
    })
    const prompt = spy.mock.calls[0]![0].prompt
    expect(prompt).toContain(REWORK_MARKER)
    expect(prompt).toContain('字幕与配音不同步')
    expect(deliverable.script).toContain('调整')
    expect(deliverable.videoKey.startsWith(storagePrefixOf('task-1', 1))).toBe(true)
  })
})
