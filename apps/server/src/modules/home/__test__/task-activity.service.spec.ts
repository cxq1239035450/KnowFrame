/**
 * @file 后台任务动态服务测试
 * @description 用内存替身代替各模块概览服务，覆盖回看起点、合并排序与生成时间。
 */
import {
  AppSection,
  TASK_ACTIVITY_LIMIT,
  TASK_ACTIVITY_RECENT_HOURS,
  type TaskActivity,
  type TaskActivityGroup,
  TaskActivityKind,
  TaskActivityState,
} from '@knowframe/shared'
import { TaskActivityService } from '../tasks/task-activity.service'

const item = (key: string, state: TaskActivityState, updatedAt: string): TaskActivity => ({
  key,
  kind: TaskActivityKind.VIDEO_SCRIPT,
  state,
  section: AppSection.VIDEO_STUDIO,
  targetId: key,
  title: key,
  description: null,
  startedAt: updatedAt,
  updatedAt,
})

const source = (group: TaskActivityGroup) => ({
  taskActivities: jest.fn().mockResolvedValue(group),
})

describe('TaskActivityService', () => {
  it('按回看时长计算起点，合并各模块后按时间倒序', async () => {
    const intel = source({
      running: [item('intel-run', TaskActivityState.RUNNING, '2026-12-08T01:00:00.000Z')],
      finished: [item('intel-done', TaskActivityState.SUCCEEDED, '2026-12-08T02:00:00.000Z')],
    })
    const knowledge = source({ running: [], finished: [] })
    const video = source({
      running: [item('video-run', TaskActivityState.RUNNING, '2026-12-08T03:00:00.000Z')],
      finished: [item('video-fail', TaskActivityState.FAILED, '2026-12-08T04:00:00.000Z')],
    })
    const service = new TaskActivityService(intel as never, knowledge as never, video as never)
    const now = new Date('2026-12-08T05:00:00.000Z')

    const feed = await service.feed(now)

    const since = new Date(now.getTime() - TASK_ACTIVITY_RECENT_HOURS * 3_600_000)
    for (const part of [intel, knowledge, video]) {
      expect(part.taskActivities).toHaveBeenCalledWith(since, TASK_ACTIVITY_LIMIT)
    }
    expect(feed.running.map(entry => entry.key)).toEqual(['video-run', 'intel-run'])
    expect(feed.finished.map(entry => entry.key)).toEqual(['video-fail', 'intel-done'])
    expect(feed.generatedAt).toBe(now.toISOString())
  })
})
