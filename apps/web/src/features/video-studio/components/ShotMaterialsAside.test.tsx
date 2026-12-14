/**
 * @file 大屏分镜图片素材栏测试
 * @description 校验参考图名称、关联状态、插入名称和关联上限，以及产品设定图的加载、缺失、失败与确认状态展示。
 */
import {
  type ProductViewSet,
  type VideoReferenceImage,
  type VideoShotResource,
  VIDEO_MAX_REFERENCE_IMAGES,
} from '@knowframe/shared'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ShotMaterialsAside } from './ShotMaterialsAside'

vi.mock('../api/reference-images.api', () => ({
  useRenameReferenceImage: () => ({ isPending: false, mutate: vi.fn() }),
}))

const generationId = '00000000-0000-4000-8000-000000000001'
const named: VideoReferenceImage = {
  id: '00000000-0000-4000-8000-000000000002',
  generationId,
  role: 'reference',
  name: '阀门正面',
  imageUrl: '/ref-a.jpg',
  createdAt: '2026-02-01T00:00:00Z',
}
const unnamed = {
  ...named,
  id: '00000000-0000-4000-8000-000000000003',
  name: null,
  imageUrl: '/ref-b.jpg',
}
const resource: VideoShotResource = { kind: 'prop', name: '球阀', imageId: named.id }
const view = {
  id: '00000000-0000-4000-8000-000000000004',
  generationId,
  status: 'succeeded',
  source: 'generated',
  note: null,
  engine: null,
  error: null,
  imageUrl: '/sheet.png',
  createdAt: '2026-02-01T00:00:00Z',
  updatedAt: '2026-02-01T00:00:00Z',
} as ProductViewSet['history'][number]
const views: ProductViewSet = {
  generationId,
  current: view,
  history: [view],
  confirmed: true,
  confirmedAt: '2026-02-01T00:00:00Z',
  running: false,
}

function render(props: Partial<ComponentProps<typeof ShotMaterialsAside>> = {}): string {
  return renderToStaticMarkup(
    <ShotMaterialsAside
      generationId={generationId}
      references={[
        named,
        unnamed,
        { ...named, id: unnamed.id + 'x', role: 'first_frame', imageUrl: '/first.jpg' },
      ]}
      resources={[resource]}
      active={new Set()}
      views={{ data: views, isLoading: false, error: null }}
      disabled={false}
      locked={false}
      onLink={vi.fn()}
      onOpen={vi.fn()}
      onInsert={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  )
}
function disabled(html: string, label: string): boolean {
  const button = html.match(/<button\b[^>]*>/g)?.find(markup => markup.includes(label))
  if (!button) throw new Error(`找不到按钮 ${label}`)
  return /\bdisabled/.test(button)
}

describe('大屏图片素材栏', () => {
  it('列出本任务参考图的名称与关联，未命名按顺序编号，不显示首帧', () => {
    const html = render()
    expect(html).toContain('阀门正面')
    expect(html).toContain('参考图 2')
    expect(html).toContain('2/' + VIDEO_MAX_REFERENCE_IMAGES)
    expect(html).toContain('查看关联 球阀')
    expect(html).toContain('未关联')
    expect(html).not.toContain('/first.jpg')
    expect(disabled(html, '关联到分镜 阀门正面')).toBe(false)
    expect(disabled(html, '插入名称 球阀')).toBe(false)
  })

  it('关联数已满、只读或上传中时禁止新建关联', () => {
    const full = Array.from({ length: VIDEO_MAX_REFERENCE_IMAGES }, (_, i) => ({
      ...resource,
      name: '资源' + i,
    }))
    expect(disabled(render({ resources: full }), '关联到分镜 参考图 2')).toBe(true)
    expect(disabled(render({ disabled: true }), '关联到分镜 参考图 2')).toBe(true)
    expect(disabled(render({ locked: true }), '查看关联 球阀')).toBe(true)
    expect(disabled(render({ disabled: true }), '插入名称 球阀')).toBe(true)
  })

  it('展示产品设定图及确认状态，缺失、生成中和失败时给出提示', () => {
    const html = render()
    expect(html).toContain('/sheet.png')
    expect(html).toContain('已确认')
    expect(
      render({ views: { data: { ...views, confirmed: false }, isLoading: false, error: null } }),
    ).toContain('待确认')
    const empty = { ...views, current: null, history: [] }
    expect(render({ views: { data: empty, isLoading: false, error: null } })).toContain(
      '还没有设定图',
    )
    expect(
      render({ views: { data: { ...empty, running: true }, isLoading: false, error: null } }),
    ).toContain('设定图生成中')
    expect(render({ views: { isLoading: false, error: new Error('网络错误') } })).toContain(
      '设定图读取失败',
    )
  })

  it('没有参考图时引导上传', () => {
    expect(render({ references: [], resources: [] })).toContain('还没有参考图')
  })
})
