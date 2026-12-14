/**
 * @file 产品三视图失败恢复面板测试
 * @description 验证报错与恢复入口同屏、首次失败无空图占位，重新生成失败仍保留先前版本，显示面板不会提交生成；有图时才提供存入素材库。
 */
import type { ProductViewItem, ProductViewSet } from '@knowframe/shared'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, vi } from 'vitest'
import { ProductViewsPanel } from './ProductViewsPanel'

const retry = vi.fn()
vi.mock('../api/product-views.api', () => ({
  useGenerateProductViews: () => ({ mutateAsync: retry, isPending: false }),
  useUploadProductView: () => ({ isPending: false }),
  useConfirmProductViews: () => ({ isPending: false }),
  useSelectProductView: () => ({ isPending: false }),
}))
vi.mock('../api/asset-library.api', () => ({
  useSaveProductViewToLibrary: () => ({ isPending: false }),
}))

const failed: ProductViewItem = {
  id: '00000000-0000-4000-8000-000000000001',
  generationId: '00000000-0000-4000-8000-000000000002',
  status: 'failed',
  imageUrl: null,
  source: 'generated',
  engine: 'agy',
  note: null,
  error:
    'agy 未返回结构化结果：空回复（agy 被拒绝的操作：Bash；只读模式下不能运行命令，应使用联网搜索与网页读取工具）',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
}
const viewed: ProductViewItem = {
  ...failed,
  id: '00000000-0000-4000-8000-000000000003',
  status: 'succeeded',
  error: null,
  imageUrl: '/existing.jpg',
  source: 'uploaded',
}

type Props = ComponentProps<typeof ProductViewsPanel>

function render(changes: Partial<ProductViewSet> = {}, locked = false): string {
  const data: ProductViewSet = {
    generationId: failed.generationId,
    current: null,
    history: [failed],
    confirmed: false,
    confirmedAt: null,
    running: false,
    ...changes,
  }
  return renderToStaticMarkup(
    <ProductViewsPanel
      generation={{ id: failed.generationId, running: false } as Props['generation']}
      query={{ data, isLoading: false, error: null } as Props['query']}
      locked={locked}
      onConfirmed={vi.fn()}
    />,
  )
}

describe('三视图失败恢复', () => {
  it('无图失败时只显示报错与一组恢复入口，不显示空状态或自动提交', () => {
    const html = render()
    expect(html).toContain('三视图生成失败')
    expect(html).toContain('请重新生成或上传三视图')
    expect(html).not.toMatch(/暂无设定图|联网搜索|只读模式|Bash|历史版本|存入素材库/)
    expect(html.match(/>重新生成</g)).toHaveLength(1)
    expect(html.match(/>上传三视图</g)).toHaveLength(1)
    expect(retry).not.toHaveBeenCalled()
  })
  it('重做失败时保留原图、确认入口及历史版本，允许上传替换', () => {
    const html = render({ current: viewed, history: [failed, viewed] })
    expect(html).toContain('已保留当前设定图')
    expect(html).toContain('/existing.jpg')
    expect(html).toContain('上传替换')
    expect(html).toContain('历史版本')
    expect(html).toContain('确认三视图，下一步')
    expect(html).toContain('存入素材库')
  })
  it('普通失败显示原因，锁定时不能重试、上传或切换跳过', () => {
    const html = render({ history: [{ ...failed, error: '生成超时' }] }, true)
    expect(html).toContain('生成超时')
    expect(html.match(/<button[^>]+disabled/g)).toHaveLength(3)
  })
  it('选择无需三视图后展示已跳过状态与恢复入口', () => {
    const html = render({ current: null, history: [], confirmed: true, skipped: true })
    expect(html).toContain('已选择无需产品三视图')
    expect(html).toContain('已跳过')
    expect(html).toContain('生成产品三视图')
  })
  it('下一次生成开始后不再显示旧失败提示', () => {
    const html = render({
      running: true,
      history: [{ ...failed, status: 'running', error: null }, failed],
    })
    expect(html).toContain('正在由本机 Agent 生成')
    expect(html).not.toContain('三视图生成失败')
  })
})
