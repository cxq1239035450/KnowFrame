/**
 * @file 产品三视图设定图展示规则测试
 * @description 覆盖按创作模板是否展示三视图面板、三视图失败原因适配、最新版本与可回选版本、确认条件与原因、轮询判断、生成开始时间与等待时长文案，以及上传图片校验与表单构造。
 */
import type { ProductViewItem, ProductViewSet } from '@knowframe/shared'
import { VIDEO_MAX_IMAGE_BYTES } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildViewUploadForm,
  checkConfirmable,
  formatWaited,
  latestAttempt,
  productViewErrorMessage,
  runningSince,
  selectableVersions,
  shouldPollProductViews,
  showsProductSheet,
  validateViewImage,
} from './product-views'

const GENERATION_ID = '00000000-0000-4000-8000-000000000001'

const item = (id: string, patch: Partial<ProductViewItem> = {}): ProductViewItem => ({
  id: `00000000-0000-4000-8000-00000000010${id}`,
  generationId: GENERATION_ID,
  status: 'succeeded',
  source: 'generated',
  note: null,
  engine: 'agy',
  error: null,
  imageUrl: `/api/v1/img/${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch,
})

const sheet = item('1')

const SET: ProductViewSet = {
  generationId: GENERATION_ID,
  current: sheet,
  history: [sheet],
  confirmed: false,
  confirmedAt: null,
  running: false,
}

describe('latestAttempt / selectableVersions', () => {
  it('最新版本取历史第一条，可回选的只含有图片的版本', () => {
    const retry = item('2', { status: 'failed', imageUrl: null, error: 'boom' })
    const set = { ...SET, history: [retry, sheet] }
    expect(latestAttempt(set)?.status).toBe('failed')
    expect(selectableVersions(set).map(v => v.id)).toEqual([sheet.id])
    expect(latestAttempt({ ...SET, history: [] })).toBeNull()
  })
})

describe('三视图历史错误说明', () => {
  const oldMessage =
    'agy 未返回结构化结果：空回复（agy 被拒绝的操作：Bash；只读模式下不能运行命令，应使用联网搜索与网页读取工具）'
  const newMessage =
    'agy 生成三视图时尝试执行终端命令，被拒绝后未找到成图。请重新生成或上传三视图。'
  it('只替换旧版 agy 误导性的通用建议，与服务端新文案一致', () => {
    expect(productViewErrorMessage(oldMessage)).toBe(newMessage)
    expect(productViewErrorMessage(newMessage)).toBe(newMessage)
  })
  it('其他失败保持原意，没有错误详情时提供可执行的恢复说明', () => {
    for (const message of [
      '图片超过最大尺寸',
      'agy 未返回结构化结果：空回复',
      'Bash 命令执行超时',
    ]) {
      expect(productViewErrorMessage(message)).toBe(message)
    }
    expect(productViewErrorMessage(null)).toContain('重新生成或上传三视图')
    expect(productViewErrorMessage('  ')).toContain('重新生成或上传三视图')
  })
})

describe('checkConfirmable', () => {
  it('有图且未确认时可以确认', () => {
    expect(checkConfirmable(SET)).toEqual({ ok: true })
  })

  it('生成中、没有图或已确认时给出原因', () => {
    expect(checkConfirmable({ ...SET, running: true })).toEqual({
      ok: false,
      reason: '设定图生成中，完成后再确认',
    })
    expect(checkConfirmable({ ...SET, current: null })).toEqual({
      ok: false,
      reason: '还没有可确认的设定图',
    })
    expect(checkConfirmable({ ...SET, current: { ...sheet, imageUrl: null } })).toMatchObject({
      ok: false,
    })
    expect(checkConfirmable({ ...SET, confirmed: true })).toEqual({
      ok: false,
      reason: '当前设定图已确认',
    })
  })
})

describe('shouldPollProductViews', () => {
  it('生成任务执行中、设定图生成中或有未完成的版本时轮询', () => {
    expect(shouldPollProductViews(undefined, true)).toBe(true)
    expect(shouldPollProductViews(undefined, false)).toBe(false)
    expect(shouldPollProductViews({ ...SET, running: true }, false)).toBe(true)
    expect(
      shouldPollProductViews({ ...SET, history: [item('5', { status: 'pending' })] }, false),
    ).toBe(true)
    expect(shouldPollProductViews(SET, false)).toBe(false)
  })
})

describe('runningSince / formatWaited', () => {
  it('取未完成版本中最早的创建时间，没有未完成的返回 undefined', () => {
    const later = item('6', { status: 'running', createdAt: '2026-01-01T00:05:00.000Z' })
    const earlier = item('7', { status: 'pending', createdAt: '2026-01-01T00:03:00.000Z' })
    expect(runningSince({ ...SET, history: [later, earlier, sheet] })).toBe(earlier.createdAt)
    expect(runningSince(SET)).toBeUndefined()
    expect(runningSince(undefined)).toBeUndefined()
  })

  it('超过一分钟按分秒显示', () => {
    expect(formatWaited(42)).toBe('42 秒')
    expect(formatWaited(754)).toBe('12 分 34 秒')
  })
})

describe('validateViewImage / buildViewUploadForm', () => {
  it('只接受支持的格式与大小', () => {
    expect(validateViewImage({ type: 'image/png', size: 100 })).toBeNull()
    expect(validateViewImage({ type: 'image/gif', size: 100 })).toContain('PNG')
    expect(validateViewImage({ type: 'image/jpeg', size: VIDEO_MAX_IMAGE_BYTES + 1 })).toContain(
      '不能超过',
    )
  })

  it('图片放在 image 字段', () => {
    const blob = new Blob(['x'], { type: 'image/png' })
    expect(buildViewUploadForm(blob).get('image')).toBeInstanceOf(Blob)
  })
})

describe('showsProductSheet', () => {
  it('外贸产品始终展示三视图面板', () => {
    expect(showsProductSheet({ contentTemplate: 'trade_product' }, { skipped: true })).toBe(true)
  })

  it('自由创作处于跳过状态时不展示，取消跳过后展示', () => {
    expect(showsProductSheet({ contentTemplate: 'free' }, { skipped: true })).toBe(false)
    expect(showsProductSheet({ contentTemplate: 'free' }, { skipped: false })).toBe(true)
  })
})
