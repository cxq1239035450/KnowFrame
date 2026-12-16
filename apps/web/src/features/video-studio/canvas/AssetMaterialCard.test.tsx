/**
 * @file 画布 AI 素材拓展卡片测试
 * @description 验证成功项默认收起，未处理项保留失败原因、单张重试与有效镜头的定位入口。
 */
import {
  VideoMaterialNeedStatus,
  type VideoGeneration,
  type VideoMaterialNeedSet,
} from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AssetMaterialCard } from './AssetMaterialCard'

const GENERATION = '9b6a3d2e-bd47-4848-bd36-d99c50d80c1b'

const needSet: VideoMaterialNeedSet = {
  generationId: GENERATION,
  proposing: false,
  proposalError: null,
  items: [
    {
      id: '00000000-0000-4000-8000-000000000011',
      generationId: GENERATION,
      shotIndexes: [0, 3],
      purpose: '车间场景',
      prompt: 'Industrial chemical reactor workshop',
      name: '日间化工反应釜车间与钢制步道场景',
      origin: 'agent',
      status: 'completed',
      imageId: '00000000-0000-4000-8000-000000000021',
      imageUrl: '/r1.png',
      error: null,
      note: null,
      attempt: 1,
      versions: [],
      createdAt: '2026-12-16T06:00:00Z',
      updatedAt: '2026-12-16T06:00:00Z',
    },
    {
      id: '00000000-0000-4000-8000-000000000012',
      generationId: GENERATION,
      shotIndexes: [0, 1],
      purpose: '法兰特写',
      prompt: 'Flange globe valve stem close-up',
      name: '管道法兰截止阀装配与阀杆特写',
      origin: 'agent',
      status: 'failed',
      imageId: null,
      imageUrl: null,
      error: '生图引擎连接超时',
      note: null,
      attempt: 1,
      versions: [],
      createdAt: '2026-12-16T06:00:00Z',
      updatedAt: '2026-12-16T06:00:00Z',
    },
  ],
}

const currentNeeds = vi.fn(() => needSet)

vi.mock('../api/material-needs.api', () => ({
  useMaterialNeeds: () => ({ data: currentNeeds(), isLoading: false, isError: false }),
  useGenerateMaterialNeeds: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useProposeMaterialNeeds: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteMaterialNeed: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('../api/reference-images.api', () => ({
  useReferenceImages: () => ({
    data: { generationId: GENERATION, firstFrame: null, references: [] },
  }),
}))

const generation = {
  id: GENERATION,
  running: false,
  scriptReview: { running: false },
  productionReviewCurrent: false,
  shots: [
    { startSec: 0, endSec: 4, visual: '车间', caption: 'S1' },
    { startSec: 4, endSec: 8, visual: '阀门', caption: 'S2' },
    { startSec: 8, endSec: 12, visual: '执行器', caption: 'S3' },
    { startSec: 12, endSec: 15, visual: '收尾', caption: 'S4' },
  ],
} as unknown as VideoGeneration

describe('AssetMaterialCard', () => {
  afterEach(() => {
    currentNeeds.mockReset()
  })

  it('默认收起成功项，失败项的每个有效镜头可单独定位', () => {
    const html = renderToStaticMarkup(
      <AssetMaterialCard generation={generation} onEdit={vi.fn()} />,
    )
    expect(html).toContain('已加入参考图 1 项')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('日间化工反应釜车间与钢制步道场景')
    expect(html).toContain('aria-label="定位镜头 S1"')
    expect(html).toContain('aria-label="定位镜头 S2"')
  })

  it('不折叠正在生成和参考图已删除的需求，也不为消失的镜头提供跳转', () => {
    currentNeeds.mockReturnValue({
      ...needSet,
      items: needSet.items.map(item =>
        item.status === VideoMaterialNeedStatus.COMPLETED
          ? { ...item, imageUrl: null }
          : { ...item, status: VideoMaterialNeedStatus.GENERATING, shotIndexes: [20] },
      ),
    })
    const html = renderToStaticMarkup(
      <AssetMaterialCard generation={generation} onEdit={vi.fn()} />,
    )
    expect(html).toContain('参考图已删除')
    expect(html).toContain('生成中')
    expect(html).not.toContain('aria-label="定位镜头 S21"')
    expect(html).not.toContain('已加入参考图 1 项')
  })

  it('仅为失败素材项渲染单张刷新图标按钮与失败原因', () => {
    const html = renderToStaticMarkup(
      <AssetMaterialCard generation={generation} onEdit={vi.fn()} />,
    )
    expect(html).toContain('1 项失败')
    expect(html).toContain('生图引擎连接超时')
    expect(html).toContain('aria-label="重新生成 管道法兰截止阀装配与阀杆特写"')
    expect(html).not.toContain('aria-label="重新生成 日间化工反应釜车间与钢制步道场景"')
  })
})
