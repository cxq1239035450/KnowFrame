/**
 * @file 脚本面板测试
 * @description 验证面板只展示脚本成果、不再放置跳转或发布按钮，多条提示只显示最重要的一条。
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { GenerationPanel } from './GenerationPanel'

const { generation } = vi.hoisted(() => ({ generation: vi.fn() }))
vi.mock('../api/video-studio.api', () => ({
  useVideoGeneration: generation,
  useVideoStudioMeta: () => ({}),
}))
vi.mock('./ScriptActions', () => ({ ScriptActions: () => null }))

function render(details: Record<string, unknown>, error?: Error): string {
  generation.mockReturnValue({
    error,
    data: {
      id: '00000000-0000-4000-8000-000000000001',
      script: '测试文案',
      videoPrompt: '场景画面',
      shots: [],
      running: false,
      interrupted: false,
      scriptReview: { status: 'pending', running: false },
      ...details,
    },
  })
  return renderToStaticMarkup(
    <MemoryRouter>
      <GenerationPanel generationId="task" />
    </MemoryRouter>,
  )
}

it('脚本完成后展示状态与脚本内容，不在面板内重复下一步或发布入口', () => {
  const html = render({ status: 'scripted' })
  expect(html).toContain('脚本已生成')
  expect(html).toContain('脚本内容')
  expect(html).not.toContain('进入视频生成')
  expect(html).not.toContain('打开剪辑')
  expect(html).not.toContain('发布到社媒平台')
})

it('旧成片不在脚本页预览', () => {
  const html = render({
    status: 'rendered',
    renderId: 'render',
    videoUrl: '/render.mp4',
  })
  expect(html).toContain('视频已生成')
  expect(html).not.toContain('/render.mp4')
})

it('请求错误与任务失败同时出现时只显示请求错误', () => {
  const html = render(
    { status: 'failed', failedStage: 'video', error: '镜头失败' },
    new Error('网络中断'),
  )
  expect(html).toContain('刷新状态失败')
  expect(html).not.toContain('镜头失败')
})
