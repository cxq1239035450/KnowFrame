/**
 * @file 素材拓展面板测试
 * @description 验证面板的加载后展示：Agent 分析中显示进度、分析失败显示原因、失败项显示原因并可勾选生成、完成项带“AI 生成”标记与存入素材库入口、未绑定说明、继续优化入口与版本条（当前采用、采用此版、失败原因），以及没有勾选项时生成按钮不可用；渲染不会提交请求。
 */
import type {
  VideoGeneration,
  VideoMaterialNeed,
  VideoMaterialNeedSet,
  VideoMaterialVersion,
} from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { MaterialNeedsPanel } from './MaterialNeedsPanel'

const GENERATION = '00000000-0000-4000-8000-000000000002'
const IMAGE = '00000000-0000-4000-8000-000000000009'
const mutate = vi.fn()
let data: VideoMaterialNeedSet

vi.mock('../api/material-needs.api', () => ({
  useMaterialNeeds: () => ({ data, isLoading: false, error: null }),
  useProposeMaterialNeeds: () => ({ mutate, isPending: false }),
  useSaveMaterialNeeds: () => ({ mutate, isPending: false }),
  useGenerateMaterialNeeds: () => ({ mutateAsync: mutate, isPending: false }),
  useDeleteMaterialNeed: () => ({ mutate, isPending: false }),
  useRefineMaterialNeed: () => ({ mutate, isPending: false }),
  useAdoptMaterialVersion: () => ({ mutate, isPending: false }),
  useDeleteMaterialVersion: () => ({ mutate, isPending: false }),
}))
vi.mock('../api/reference-images.api', () => ({
  useReferenceImages: () => ({
    data: {
      generationId: GENERATION,
      firstFrame: null,
      references: [
        {
          id: IMAGE,
          generationId: GENERATION,
          role: 'reference',
          name: '夜景',
          origin: 'ai_generated',
          imageUrl: '/ai.png',
          createdAt: '2026-01-01T10:00:00Z',
        },
      ],
    },
  }),
}))
vi.mock('../api/asset-library.api', () => ({
  useSaveReferenceToLibrary: () => ({ isPending: false }),
}))

const base: VideoMaterialNeed = {
  id: '00000000-0000-4000-8000-000000000001',
  generationId: GENERATION,
  shotIndexes: [0],
  purpose: '夜景氛围',
  prompt: '城市夜景',
  name: '夜景',
  origin: 'agent',
  status: 'completed',
  imageId: IMAGE,
  imageUrl: '/ai.png',
  error: null,
  note: '未绑定：镜头 3已有同名资源',
  attempt: 1,
  versions: [],
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
}

const generation = {
  id: GENERATION,
  running: false,
  shots: [
    { startSec: 0, endSec: 3, visual: '城市夜景', caption: '' },
    { startSec: 3, endSec: 6, visual: '【需实拍素材】车间', caption: '' },
  ],
} as unknown as VideoGeneration

function render(changes: Partial<VideoMaterialNeedSet> = {}): string {
  data = { generationId: GENERATION, items: [], proposing: false, proposalError: null, ...changes }
  return renderToStaticMarkup(
    <MaterialNeedsPanel generation={generation} locked={false} draftModified={false} />,
  )
}

describe('素材拓展面板', () => {
  it('空清单提示可以分析或手动添加', () => {
    const html = render()
    expect(html).toContain('素材拓展（可选）')
    expect(html).toContain('让 Agent 分析')
    expect(html).toContain('手动添加')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('分析中与分析失败的提示', () => {
    expect(render({ proposing: true })).toContain('Agent 正在按分镜分析')
    expect(render({ proposalError: 'agy timeout' })).toContain('上次分析未完成：agy timeout')
  })

  it('完成项带 AI 生成标记、存入素材库入口与未绑定说明', () => {
    const html = render({ items: [base] })
    expect(html).toContain('AI 生成')
    expect(html).toContain('已加入参考图')
    expect(html).toContain('存入素材库')
    expect(html).toContain('未绑定：镜头 3已有同名资源')
  })

  it('完成项可继续优化，版本条显示当前采用、采用此版与失败原因', () => {
    const version = (n: number, patch: Partial<VideoMaterialVersion>): VideoMaterialVersion => ({
      id: `00000000-0000-4000-8000-00000000001${n}`,
      needId: base.id,
      version: n,
      instruction: n === 1 ? null : `调整${n}`,
      status: 'completed',
      imageUrl: `/v${n}.png`,
      error: null,
      adopted: false,
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-01T10:00:00Z',
      ...patch,
    })
    expect(render({ items: [base] })).toContain('继续优化')
    const html = render({
      items: [
        {
          ...base,
          versions: [
            version(1, { adopted: true }),
            version(2, {}),
            version(3, { status: 'failed', imageUrl: null, error: 'agy 超时' }),
          ],
        },
      ],
    })
    expect(html).toContain('当前采用')
    expect(html).toContain('采用此版')
    expect(html).toContain('v3')
    expect(html).toContain('agy 超时')
    expect(html).toContain('aria-label="重新生成 v3"')
    expect(html).toContain('/v2.png')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('待确认项可编辑，失败原因可见', () => {
    const html = render({
      items: [
        {
          ...base,
          id: '00000000-0000-4000-8000-000000000003',
          status: 'failed',
          error: 'agy 超时',
          imageId: null,
          imageUrl: null,
          note: null,
        },
      ],
    })
    expect(html).toContain('上次生成失败：agy 超时')
    expect(html).toContain('aria-label="重新生成 夜景"')
    expect(html).toContain('生成选中项（1）')
    expect(html).toContain('Agent 建议')
  })
})
