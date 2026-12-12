/**
 * @file 后台任务动态 schema 测试
 * @description 覆盖任务动态与任务列表的合法、非法样例。
 */
import { describe, expect, it } from 'vitest'
import {
  AppSection,
  TASK_ACTIVITY_KIND_LABELS,
  TaskActivityFeedSchema,
  TaskActivityKind,
  TaskActivitySchema,
  TaskActivityState,
} from '../index'

const activity = {
  key: 'video-render-11111111-1111-4111-8111-111111111111-2',
  kind: TaskActivityKind.VIDEO_RENDER,
  state: TaskActivityState.RUNNING,
  section: AppSection.VIDEO_STUDIO,
  targetId: '11111111-1111-4111-8111-111111111111',
  title: '视频渲染',
  description: '三通阀 · 渲染中',
  startedAt: '2026-12-08T01:00:00.000Z',
  updatedAt: '2026-12-08T01:02:00.000Z',
}

describe('TaskActivitySchema', () => {
  it('接受合法的任务动态，说明可以为空', () => {
    expect(TaskActivitySchema.parse(activity)).toEqual(activity)
    expect(TaskActivitySchema.parse({ ...activity, description: null }).description).toBeNull()
  })

  it('拒绝未知的类型、状态、空 key 与非 ISO 时间', () => {
    expect(TaskActivitySchema.safeParse({ ...activity, kind: 'unknown' }).success).toBe(false)
    expect(TaskActivitySchema.safeParse({ ...activity, state: 'done' }).success).toBe(false)
    expect(TaskActivitySchema.safeParse({ ...activity, key: '' }).success).toBe(false)
    expect(TaskActivitySchema.safeParse({ ...activity, startedAt: '昨天' }).success).toBe(false)
  })

  it('每种任务类型都有中文名称', () => {
    for (const kind of Object.values(TaskActivityKind)) {
      expect(TASK_ACTIVITY_KIND_LABELS[kind]).toBeTruthy()
    }
  })
})

describe('TaskActivityFeedSchema', () => {
  it('接受运行中与已结束列表，缺少生成时间时拒绝', () => {
    const feed = {
      running: [activity],
      finished: [{ ...activity, state: TaskActivityState.SUCCEEDED }],
      generatedAt: '2026-12-08T01:03:00.000Z',
    }
    expect(TaskActivityFeedSchema.parse(feed)).toEqual(feed)
    expect(TaskActivityFeedSchema.safeParse({ running: [], finished: [] }).success).toBe(false)
  })
})
