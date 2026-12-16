/**
 * @file 画布合成预览列渲染测试
 * @description 校验缺素材、镜头就绪、成片下载及读取失败的操作边界。使用静态渲染，不会调用真实合成接口。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VideoGenerationStatus, type VideoClip, type VideoGeneration } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { PreviewColumn } from './PreviewColumn'

const { clips } = vi.hoisted(() => ({ clips: vi.fn() }))
vi.mock('@/lib/workspace', () => ({ currentWorkspaceId: () => 'my-workspace' }))
afterEach(() => vi.unstubAllGlobals())
vi.mock('../api/video-studio.api', () => ({
  useVideoClips: clips,
  useComposeVideo: () => ({ isPending: false }),
}))
vi.mock('../api/reference-images.api', () => ({
  useReferenceImages: () => ({ data: { firstFrame: null } }),
}))

const clip = {
  id: '57ab9111-6a51-49c3-b763-10cf0f7f27da',
  generationId: 'task',
  shotIndex: 0,
  status: 'succeeded',
  mediaUrl: '/segment.mp4',
  audio: false,
} as VideoClip

function render(patch: Partial<VideoGeneration>, media: VideoClip[] = [], error?: Error): string {
  clips.mockReturnValue({ data: media, error, isError: Boolean(error) })
  const task = {
    id: 'task',
    status: 'clips_ready',
    imageUrl: '/product.png',
    clipSplitMode: 'per_shot',
    aspectRatio: '9:16',
    durationSec: 7,
    captionsEnabled: true,
    shots: [{ startSec: 0, endSec: 7, caption: '画布字幕' }],
    attempt: 1,
    ...patch,
  } as VideoGeneration
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <PreviewColumn generation={task} currentSec={0} />
    </QueryClientProvider>,
  )
}

it('未生成时可预览产品原图，不提供精剪或发布入口', () => {
  const html = render({ status: VideoGenerationStatus.SCRIPTED })
  expect(html).toContain('产品示意')
  expect(html).toContain('需要先生成镜头')
  expect(html).toContain('disabled')
  expect(html).not.toContain('精细剪辑')
  expect(html).not.toContain('发布成片')
})

it('镜头齐备时显示所用片段及字幕，只提供本地合成操作', () => {
  const html = render({}, [clip])
  expect(html).toContain('P1 镜头预览')
  expect(html).toContain('画布字幕')
  expect(html).toContain('一键合成成片')
  expect(html).not.toContain('下载成片')
  expect(html).not.toContain('disabled')
})

it('已有成片提供下载，避免重复叠加字幕', () => {
  const html = render(
    { status: VideoGenerationStatus.RENDERED, renderId: 'render', videoUrl: '/final.mp4' },
    [clip],
  )
  expect(html).toContain('下载成片')
  expect(html).toContain('href="/final.mp4"')
  expect(html).toContain('download=')
  expect(html).not.toContain('画布字幕')
})

it('镜头查询失败时即使有缓存也不可直接合成', () => {
  const html = render({}, [clip], new Error('权限不足'))
  expect(html).toContain('重试')
  expect(html).toContain('disabled')
})

it('当前标签页有尚未提交的精剪草稿时，不推进合成轮次使草稿失效', () => {
  const draft = {
    clipIds: [clip.id],
    captions: [{ startSec: 0, endSec: 3, caption: '尚未定稿' }],
    captionsEnabled: true,
    keepAudio: false,
  }
  vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify(draft) })
  const html = render({}, [clip])
  expect(html).toContain('剪辑草稿')
  expect(html).toContain('disabled')
  expect(html).not.toContain('尚未定稿')
})
