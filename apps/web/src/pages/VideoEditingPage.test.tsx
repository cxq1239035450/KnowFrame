/**
 * @file 视频剪辑页状态回归测试
 * @description 使用离线接口替身检查历史成片、分组选材与字幕、缺失素材、字幕冲突、合成与重试路径，以及页头的流程进度和唯一的下一步按钮。
 */
import { VideoClipSplitMode, type VideoClip, type VideoGeneration } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { VideoEditingPage } from './VideoEditingPage'

const id = '00000000-0000-4000-8000-000000000001'
const clip: VideoClip = {
  id: '00000000-0000-4000-8000-000000000002',
  generationId: id,
  shotIndex: 0,
  mediaUrl: '/test-clip.mp4',
  audio: false,
  status: 'succeeded',
  durationSec: 3,
  workflowVersion: 'v1',
  createdAt: '2026-01-01T00:00:00Z',
  error: null,
}
const shot = { startSec: 0, endSec: 3, caption: '示例字幕', visual: '近景' }
let current: Partial<VideoGeneration>
let clips: VideoClip[]
vi.mock('@/features/video-studio/api/video-studio.api', () => ({
  useVideoGeneration: () => ({ data: current }),
  useVideoClips: () => ({ data: clips }),
  useVideoStudioMeta: () => ({ data: { narrationAvailable: true } }),
  useComposeVideo: () => ({ isPending: false }),
}))
vi.mock('@/features/video-studio/api/video-publication.api', () => ({
  useBatchRenderPublications: () => ({}),
}))

function view(overrides: Partial<VideoGeneration>, sources: VideoClip[] = [clip]): string {
  current = {
    id,
    attempt: 1,
    title: '示例任务',
    script: '已生成',
    videoPrompt: '分镜',
    durationSec: 3,
    shots: [shot],
    clipSplitMode: 'per_shot',
    clipAudio: false,
    captionsEnabled: true,
    status: 'rendered',
    renderId: '00000000-0000-4000-8000-000000000003',
    videoUrl: '/test-render.mp4',
    edit: null,
    running: false,
    interrupted: false,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
  clips = sources
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/video-editing?generation=' + id]}>
      <VideoEditingPage />
    </MemoryRouter>,
  )
}

describe('视频剪辑页', () => {
  it('缺少剪辑快照和原始镜头的历史成片仍可直接预览并发布', () => {
    const html = view({}, [])
    expect(html).toContain('/test-render.mp4')
    expect(html).toContain('成片已就绪')
    expect(html).toContain('发布这版成片')
    expect(html).toContain('查看成片与发布')
    expect(html).toContain('去生成镜头')
    expect(html).not.toContain('重新合成')
  })
  it('历史成片仍有可用镜头时直接初始化剪辑', () => {
    const html = view({})
    expect(html).toContain('/test-render.mp4')
    expect(html).toContain('/test-clip.mp4')
    expect(html).toContain('示例字幕')
    expect(html).toContain('中文旁白')
    expect(html).toContain('叠加片头标题')
    expect(html).toContain('轻音乐')
    expect(html).toContain('所选素材均为静音')
    expect(html).toContain('重新合成')
  })
  it('合并的镜头共用一个版本选择器，字幕逐镜保留，旧单镜不会混入预览', () => {
    const html = view(
      {
        clipSplitMode: VideoClipSplitMode.SMART,
        durationSec: 6,
        shots: [shot, { ...shot, startSec: 3, endSec: 6, caption: '第二句字幕' }],
      },
      [
        clip,
        {
          ...clip,
          id: '00000000-0000-4000-8000-000000000004',
          shotEndIndex: 1,
          durationSec: 6,
          mediaUrl: '/combined.mp4',
        },
      ],
    )
    expect(html).toContain('镜头 1–2 素材版本')
    expect(html).toContain('定位镜头 2，全片 3 秒')
    expect(html).toContain('已选 1/1 段')
    expect(html).toContain('/combined.mp4')
    expect(html).not.toContain('/test-clip.mp4')
    expect(html).toContain('示例字幕')
    expect(html).toContain('第二句字幕')
  })
  it('合成任务执行中不显示重复提交，失败或中断后可直接重试', () => {
    const pending = view({ status: 'composing', running: true })
    expect(pending).toContain('正在合成')
    expect(pending).not.toContain('重新合成')
    expect(pending).toContain('发布已合成版本')
    expect(pending).toContain('合成中…')
    expect(view({ status: 'composing', interrupted: true })).toContain('重试合成')
    expect(view({ status: 'failed', failedStage: 'compose', error: '失败' })).toContain('重试合成')
  })
  it('重制失败时保留旧版素材，并给出返回上一步重试的入口', () => {
    expect(view({ status: 'failed', failedStage: 'script', error: '失败' })).toContain(
      '返回脚本重试',
    )
    expect(view({ status: 'rendering', interrupted: true })).toContain('返回镜头重试')
  })
  it('旧版失效不会静默换片，出现明确的补选入口', () => {
    const html = view({
      edit: {
        clipIds: ['00000000-0000-4000-8000-000000000004'],
        captionsEnabled: false,
        keepAudio: false,
        captions: [],
      },
    })
    expect(html).toContain('补选最新可用版本')
    expect(html).not.toContain('/test-clip.mp4')
  })
  it('页头显示当前任务与四步进度，没有成片时下一步不可用', () => {
    const html = view({ status: 'clips_ready', renderId: null, videoUrl: null })
    expect(html).toContain('示例任务')
    expect(html).toContain('切换任务')
    for (const step of ['脚本创作', '视频生成', '视频剪辑', '成片与发布'])
      expect(html).toContain(step)
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*?查看成片与发布/)
  })
  it('没有选择任务时只引导去全部任务选择或新建脚本', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/video-editing']}>
        <VideoEditingPage />
      </MemoryRouter>,
    )
    expect(html).toContain('去全部任务选择')
    expect(html).toContain('新建脚本')
  })
})
