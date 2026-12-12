/**
 * @file 产品三视图设定图映射测试
 * @description 验证设定图的对外结构与图片地址、排队或执行中的设定图在任务已不在队列中时显示为已中断的失败，以及设定图集合的当前选用（唯一一张）、历史排序、确认状态与执行中标记。
 */
import { ProductViewSource, ProductViewStatus } from '@knowframe/shared'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import {
  INTERRUPTED_MESSAGE,
  productViewImageUrl,
  toProductViewItem,
  toProductViewSet,
} from '../views/product-view.mapper'

const at = (second: number): Date => new Date(Date.UTC(2026, 0, 1, 0, 0, second))

const item = (overrides: Partial<VideoProductViewEntity> = {}): VideoProductViewEntity => ({
  id: 'item-1',
  generationId: 'gen-1',
  view: 'sheet',
  source: ProductViewSource.GENERATED,
  round: 1,
  status: ProductViewStatus.SUCCEEDED,
  storageKey: 'k.png',
  contentType: 'image/png',
  sha256: 'a'.repeat(64),
  note: null,
  engine: 'mock',
  error: null,
  createdAt: at(1),
  updatedAt: at(2),
  ...overrides,
})

const generation = (overrides: Partial<VideoGenerationEntity> = {}): VideoGenerationEntity =>
  ({
    id: 'gen-1',
    productViewIds: {},
    productViewsConfirmedIds: null,
    productViewsConfirmedAt: null,
    productViewRound: 1,
    ...overrides,
  }) as VideoGenerationEntity

describe('toProductViewItem', () => {
  it('映射为对外结构，有存储 key 时给出图片地址', () => {
    expect(toProductViewItem(item(), false)).toEqual({
      id: 'item-1',
      generationId: 'gen-1',
      status: ProductViewStatus.SUCCEEDED,
      source: ProductViewSource.GENERATED,
      note: null,
      engine: 'mock',
      error: null,
      imageUrl: productViewImageUrl('gen-1', 'item-1'),
      createdAt: at(1).toISOString(),
      updatedAt: at(2).toISOString(),
    })
    expect(productViewImageUrl('gen-1', 'item-1')).toBe(
      '/api/v1/video-generations/gen-1/product-views/items/item-1/image',
    )
    expect(toProductViewItem(item({ storageKey: null }), false).imageUrl).toBeNull()
  })

  it.each([ProductViewStatus.PENDING, ProductViewStatus.RUNNING])(
    '%s 的设定图在任务仍在队列中时保持原状态，否则显示为已中断的失败',
    status => {
      const entity = item({ status, storageKey: null })
      expect(toProductViewItem(entity, true)).toMatchObject({ status, error: null })
      expect(toProductViewItem(entity, false)).toMatchObject({
        status: ProductViewStatus.FAILED,
        error: INTERRUPTED_MESSAGE,
      })
    },
  )

  it('已结束的设定图不受队列状态影响', () => {
    const failed = item({ status: ProductViewStatus.FAILED, error: '原因' })
    expect(toProductViewItem(failed, false)).toMatchObject({ error: '原因' })
  })
})

describe('toProductViewSet', () => {
  const first = item({ id: 's1', createdAt: at(1) })
  const second = item({ id: 's2', createdAt: at(2) })

  it('给出当前选用、按创建时间倒序的历史与确认状态', () => {
    const set = toProductViewSet(
      generation({
        productViewIds: { sheet: 's1' },
        productViewsConfirmedIds: { sheet: 's1' },
        productViewsConfirmedAt: at(9),
      }),
      [first, second],
      false,
    )
    expect(set.current?.id).toBe('s1')
    expect(set.history.map(view => view.id)).toEqual(['s2', 's1'])
    expect(set).toMatchObject({
      generationId: 'gen-1',
      confirmed: true,
      confirmedAt: at(9).toISOString(),
      running: false,
    })
  })

  it('选用的设定图不在列表中时为空，选用与确认不一致时未确认', () => {
    const set = toProductViewSet(
      generation({
        productViewIds: { sheet: 'gone' },
        productViewsConfirmedIds: { sheet: 's1' },
      }),
      [first],
      false,
    )
    expect(set.current).toBeNull()
    expect(set.confirmed).toBe(false)
    expect(set.confirmedAt).toBeNull()
  })

  it('执行中只对当前版本的未完成设定图生效，旧版本的未完成设定图显示为中断', () => {
    const current = item({
      id: 'p2',
      status: ProductViewStatus.PENDING,
      round: 2,
      storageKey: null,
    })
    const stale = item({ id: 'p1', status: ProductViewStatus.RUNNING, round: 1, storageKey: null })
    const set = toProductViewSet(generation({ productViewRound: 2 }), [current, stale], true)
    const byId = new Map(set.history.map(view => [view.id, view]))
    expect(set.running).toBe(true)
    expect(byId.get('p2')?.status).toBe(ProductViewStatus.PENDING)
    expect(byId.get('p1')).toMatchObject({
      status: ProductViewStatus.FAILED,
      error: INTERRUPTED_MESSAGE,
    })
  })
})
