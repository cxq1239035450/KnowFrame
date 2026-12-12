/**
 * @file 后台任务动态工具测试
 * @description 覆盖时间转换、说明截取与按 key 去重、拆分排序截取。
 */
import { AppSection, TaskActivityKind, TaskActivityState } from '@knowframe/shared'
import { excerpt, groupTaskActivities, toTaskActivity } from '../task-activity.util'

const make = (key: string, state: TaskActivityState, started: string, updated: string) =>
  toTaskActivity({
    key,
    kind: TaskActivityKind.VIDEO_SCRIPT,
    state,
    section: AppSection.VIDEO_STUDIO,
    targetId: key,
    title: '视频脚本',
    description: null,
    startedAt: new Date(started),
    updatedAt: new Date(updated),
  })

describe('task-activity.util', () => {
  it('时间转为 ISO 字符串', () => {
    const item = make('a', TaskActivityState.RUNNING, '2026-12-08T01:00:00Z', '2026-12-08T01:05:00Z')
    expect(item.startedAt).toBe('2026-12-08T01:00:00.000Z')
    expect(item.updatedAt).toBe('2026-12-08T01:05:00.000Z')
  })

  it('截取时压缩空白，不拆开 emoji', () => {
    expect(excerpt('  三通   阀 ', 10)).toBe('三通 阀')
    expect(excerpt('😀😀😀😀', 2)).toBe('😀😀…')
  })

  it('去重后拆分为运行中与已结束，分别按开始、结束时间倒序并截取', () => {
    const group = groupTaskActivities(
      [
        make('r1', TaskActivityState.RUNNING, '2026-12-08T01:00:00Z', '2026-12-08T03:00:00Z'),
        make('r2', TaskActivityState.RUNNING, '2026-12-08T02:00:00Z', '2026-12-08T02:00:00Z'),
        make('r1', TaskActivityState.SUCCEEDED, '2026-12-08T01:00:00Z', '2026-12-08T04:00:00Z'),
        make('f1', TaskActivityState.SUCCEEDED, '2026-12-08T00:00:00Z', '2026-12-08T01:00:00Z'),
        make('f2', TaskActivityState.FAILED, '2026-12-08T00:00:00Z', '2026-12-08T02:00:00Z'),
        make('f3', TaskActivityState.FAILED, '2026-12-08T00:00:00Z', '2026-12-07T02:00:00Z'),
      ],
      2,
    )
    expect(group.running.map(item => item.key)).toEqual(['r2', 'r1'])
    expect(group.finished.map(item => item.key)).toEqual(['f2', 'f1'])
  })
})
