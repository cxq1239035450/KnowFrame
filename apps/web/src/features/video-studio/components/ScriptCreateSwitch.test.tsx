/**
 * @file 新建脚本方式切换测试
 * @description 使用服务端静态渲染与模拟控制器检查表单 / 对话两种方式的内容、对话方式的开场问题与要点卡片，以及要点不完整时禁用“确认创建”。
 */
import {
  EMPTY_VIDEO_BRIEF_STATE,
  EnterpriseProfileStatus,
  validateVideoBrief,
  type VideoBriefState,
} from '@knowframe/shared'
import { App } from 'antd'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { WorkspaceContext } from '@/lib/workspace-context'
import type { BriefChatController } from '../hooks/useBriefChatCreate'
import type { ScriptCreateMode } from '../video-brief-view'
import { ScriptCreateSwitch } from './ScriptCreateSwitch'

const controller = vi.hoisted(() => ({ current: undefined as unknown }))

vi.mock('../hooks/useBriefChatCreate', () => ({
  useBriefChatCreate: () => controller.current,
}))
vi.mock('../api/video-studio.api', () => ({
  useCreateVideoGeneration: () => ({ isPending: false }),
  useIndustryTopics: () => ({ data: { items: [] } }),
  useVideoStudioMeta: () => ({}),
}))
vi.mock('../api/characters.api', () => ({
  useSelectableCharacters: () => ({ data: { items: [] }, isLoading: false, isError: false }),
}))

const image = {
  image: undefined,
  error: undefined,
  preparing: false,
  select: vi.fn(),
  clear: vi.fn(),
}

function chatController(brief: VideoBriefState): BriefChatController {
  return {
    conversation: { data: { messages: [] } } as unknown as BriefChatController['conversation'],
    starting: false,
    startError: undefined,
    retryStart: vi.fn(),
    brief,
    busy: false,
    pending: false,
    sending: false,
    image,
    firstFrame: image,
    imagesLost: false,
    validation: validateVideoBrief(brief),
    creating: false,
    retryingId: undefined,
    send: vi.fn(),
    retry: vi.fn(),
    change: vi.fn(),
    selectDirection: vi.fn(),
    restart: vi.fn(),
    create: vi.fn(),
  }
}

function render(mode: ScriptCreateMode): string {
  const current = {
    id: '00000000-0000-4000-8000-000000000001',
    name: '示例企业',
    status: EnterpriseProfileStatus.COMPLETED,
  }
  return renderToStaticMarkup(
    <MemoryRouter>
      <App>
        <WorkspaceContext.Provider
          value={{ current, directory: { items: [current], canCreate: true } }}
        >
          <ScriptCreateSwitch mode={mode} onModeChange={vi.fn()} onCreated={vi.fn()} />
        </WorkspaceContext.Provider>
      </App>
    </MemoryRouter>,
  )
}

const createButton = (html: string): string | undefined =>
  html.match(/<button(?:(?!<button).)*?确认创建/)?.[0]

it('表单方式显示脚本创作表单，两种方式都可切换', () => {
  const html = render('form')
  expect(html).toContain('表单填写')
  expect(html).toContain('对话创建')
  expect(html).toContain('生成脚本')
  expect(html).not.toContain('脚本要点')
})

it('对话方式显示开场问题、图片附件、要点与创意方向，要点不完整时禁用确认创建', () => {
  controller.current = chatController(EMPTY_VIDEO_BRIEF_STATE)
  const html = render('chat')
  for (const text of [
    '我有产品图，做一条 TikTok 带货视频',
    '产品原图',
    '首帧图',
    '脚本要点',
    '文案或产品原图至少提供一项',
    '创意方向',
    '视频生成方式',
    '在表单中调整',
  ]) {
    expect(html).toContain(text)
  }
  expect(html).not.toContain('填入示例')
  expect(html).not.toContain('外贸预设')
  expect(createButton(html)).toContain('disabled')
})

it('要点齐全时可以确认创建', () => {
  controller.current = chatController({
    ...EMPTY_VIDEO_BRIEF_STATE,
    fields: { inputText: '不锈钢球阀' },
    sources: { inputText: 'chat' },
  })
  const html = render('chat')
  expect(html).toContain('要点齐全')
  expect(html).toContain('对话提取')
  expect(createButton(html)).not.toContain('disabled')
})
