/**
 * @file 后台任务通知纯函数测试
 * @description 覆盖详情页地址映射、已读状态读写、未读判断、全部已读与刚结束任务的识别。
 */
import {
  AppSection,
  type TaskActivity,
  TaskActivityKind,
  TaskActivityState,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  initialReadState,
  isUnread,
  markAllRead,
  markRead,
  newlyFinished,
  parseReadState,
  READ_KEYS_MAX,
  snapshotFeed,
  taskLink,
} from './task-center'

const activity = (overrides: Partial<TaskActivity> = {}): TaskActivity => ({
  key: 'video-render-g1-2',
  kind: TaskActivityKind.VIDEO_RENDER,
  state: TaskActivityState.SUCCEEDED,
  section: AppSection.VIDEO_STUDIO,
  targetId: 'g1',
  title: '视频渲染',
  description: null,
  startedAt: '2026-12-08T01:00:00.000Z',
  updatedAt: '2026-12-08T02:00:00.000Z',
  ...overrides,
})

describe('taskLink', () => {
  it('按任务类型拼详情页地址', () => {
    const link = (kind: TaskActivityKind, targetId = 'x1') => taskLink(activity({ kind, targetId }))
    expect(link(TaskActivityKind.INTEL_COLLECTION)).toBe('/intel?tab=collections&collection=x1')
    expect(link(TaskActivityKind.TREND_SUMMARY)).toBe('/intel?tab=collections&collection=x1')
    expect(link(TaskActivityKind.AUDIENCE_PERSONA)).toBe('/intel?tab=personas')
    expect(link(TaskActivityKind.VIDEO_ANALYSIS)).toBe('/video-analysis?analysis=x1')
    expect(link(TaskActivityKind.VIDEO_SCRIPT)).toBe('/video-studio?tab=generate&generation=x1')
    expect(link(TaskActivityKind.VIDEO_RENDER)).toBe('/video-studio?tab=generate&generation=x1')
    expect(link(TaskActivityKind.VIDEO_PUBLICATION)).toBe(
      '/video-studio?tab=publish&publishRender=x1',
    )
    expect(link(TaskActivityKind.KNOWLEDGE_ASSESSMENT, 'a b')).toBe(
      '/knowledge-approvals?candidate=a%20b',
    )
  })
})

describe('read state', () => {
  it('读取存储时校验内容，损坏或缺失返回 null', () => {
    const state = { since: '2026-12-08T00:00:00.000Z', keys: ['a'] }
    expect(parseReadState(JSON.stringify(state))).toEqual(state)
    expect(parseReadState('{bad')).toBeNull()
    expect(parseReadState(JSON.stringify({ since: '昨天', keys: [] }))).toBeNull()
    expect(parseReadState(null)).toBeNull()
  })

  it('基准时间之后结束且没有单独标记的才算未读，运行中的不算', () => {
    const state = initialReadState('2026-12-08T01:30:00.000Z')
    expect(isUnread(activity(), state)).toBe(true)
    expect(isUnread(activity({ updatedAt: '2026-12-08T01:00:00.000Z' }), state)).toBe(false)
    expect(isUnread(activity({ state: TaskActivityState.RUNNING }), state)).toBe(false)
    expect(isUnread(activity(), markRead(state, ['video-render-g1-2']))).toBe(false)
  })

  it('单独标记去重并限制条数', () => {
    const state = initialReadState('2026-12-08T00:00:00.000Z')
    expect(markRead(markRead(state, ['a']), ['a'])).toEqual({ ...state, keys: ['a'] })
    const many = Array.from({ length: READ_KEYS_MAX + 5 }, (_, index) => `k${index}`)
    const capped = markRead(state, many)
    expect(capped.keys).toHaveLength(READ_KEYS_MAX)
    expect(capped.keys[0]).toBe('k5')
  })

  it('全部已读把基准时间前移并记下当前列表，不会后移', () => {
    const state = initialReadState('2026-12-08T00:00:00.000Z')
    const all = markAllRead(state, [activity()], '2026-12-08T03:00:00.000Z')
    expect(all).toEqual({ since: '2026-12-08T03:00:00.000Z', keys: ['video-render-g1-2'] })
    expect(isUnread(activity({ updatedAt: '2026-12-08T04:00:00.000Z' }), all)).toBe(false)
    expect(markAllRead(all, [], '2026-12-08T01:00:00.000Z').since).toBe('2026-12-08T03:00:00.000Z')
  })
})

describe('newlyFinished', () => {
  const previous = snapshotFeed({
    generatedAt: '2026-12-08T03:00:00.000Z',
    running: [activity({ key: 'was-running', state: TaskActivityState.RUNNING })],
    finished: [activity({ key: 'old', updatedAt: '2026-12-08T03:30:00.000Z' })],
  })

  it('上一次还在运行的任务结束时算刚结束', () => {
    const done = [activity({ key: 'was-running', updatedAt: '2026-12-08T02:59:00.000Z' })]
    expect(newlyFinished(previous, done).map(item => item.key)).toEqual(['was-running'])
  })

  it('两次轮询之间开始又结束的任务也算刚结束，更早结束的不算', () => {
    const done = [
      activity({ key: 'quick', updatedAt: '2026-12-08T03:00:05.000Z' }),
      activity({ key: 'earlier', updatedAt: '2026-12-08T02:00:00.000Z' }),
    ]
    expect(newlyFinished(previous, done).map(item => item.key)).toEqual(['quick'])
  })

  it('上一次已在已结束列表里的任务不重复通知，即使更新时间变了', () => {
    const done = [activity({ key: 'old', updatedAt: '2026-12-08T04:00:00.000Z' })]
    expect(newlyFinished(previous, done)).toEqual([])
  })
})
