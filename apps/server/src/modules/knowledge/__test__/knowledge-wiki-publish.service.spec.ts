/**
 * @file Wiki 发布服务测试
 * @description 验证作品 markdown 的内容（分镜表格转义、质检、审核、引用链接）与按归档路径幂等发布。
 */
import { MockWikiAdapter } from '@integrations/wiki/adapters/mock.adapter'
import { QcIssueType } from '@knowframe/shared'
import type { ArchiveWorkInput } from '../ingest/knowledge-ingest.service'
import {
  KnowledgeWikiPublishService,
  buildWorkMarkdown,
} from '../wiki/knowledge-wiki-publish.service'

const input: ArchiveWorkInput = {
  taskId: 'task-1',
  title: '新品 X1 宣传短片',
  requirement: '30 秒，突出续航',
  round: 1,
  reviewComments: '节奏好',
  deliverable: {
    script: '开场……收尾',
    storyboard: [
      { index: 0, description: '镜头 | 一', narration: '第一行\n第二行', durationSec: 3.5 },
    ],
    shotKeys: [],
    voiceoverKey: 'videos/task-1/round-1/voiceover.mp3',
    subtitles: '',
    videoKey: 'videos/task-1/round-1/final.mp4',
    qc: {
      score: 92,
      passed: true,
      issues: [{ type: QcIssueType.SUBTITLE, timecode: '00:00:03', description: '字幕偏移' }],
    },
    citations: [
      {
        entryId: '11111111-1111-4111-8111-111111111111',
        version: 2,
        title: '行业报告',
        sourceUrl: 'https://example.com/r',
      },
      {
        entryId: '22222222-2222-4222-8222-222222222222',
        version: 1,
        title: '内部资料',
        sourceUrl: null,
      },
    ],
  },
}

describe('buildWorkMarkdown', () => {
  it('包含需求、分镜、质检、审核与引用资料', () => {
    const markdown = buildWorkMarkdown(input)
    expect(markdown).toContain('# 新品 X1 宣传短片')
    expect(markdown).toContain('第 2 轮通过审核')
    expect(markdown).toContain('| 1 | 镜头 \\| 一 | 第一行 第二行 | 3.5s |')
    expect(markdown).toContain('得分 **92**（通过）')
    expect(markdown).toContain('`00:00:03` subtitle：字幕偏移')
    expect(markdown).toContain('- 审核意见：节奏好')
    expect(markdown).toContain(
      '[行业报告](https://example.com/r)（条目 `11111111-1111-4111-8111-111111111111` · 第 2 版）',
    )
    expect(markdown).toContain('- 内部资料（条目')
  })
})

describe('KnowledgeWikiPublishService', () => {
  it('发布到 <归档前缀>/<任务 id>，重复发布更新同一页面', async () => {
    const wiki = new MockWikiAdapter()
    const config = { get: jest.fn(() => 'knowframe/archive') }
    const service = new KnowledgeWikiPublishService(wiki, config as never)

    const first = await service.publish(input)
    const second = await service.publish({ ...input, reviewComments: '更新后' })

    expect(first).toMatchObject({ path: 'knowframe/archive/task-1', created: true })
    expect(second).toMatchObject({ id: first.id, created: false })
    expect((await wiki.getPage(first.id)).content).toContain('更新后')
    expect(
      (await wiki.listPages()).filter(page => page.path === 'knowframe/archive/task-1'),
    ).toHaveLength(1)
  })
})
