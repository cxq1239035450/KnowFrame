/**
 * @file 后台任务通知 hook
 * @description 组合任务动态轮询与已读状态：已读状态按当前企业保存在 localStorage（第一次使用时以服务端时间为基准），计算未读的已结束任务；两次轮询之间结束的任务弹出右上角通知（一次结束较多时合并为一条），点击通知打开对应详情页并标记已读。
 */
import { workspaceStorageKey } from '@/lib/workspace'
import { TASK_ACTIVITY_KIND_LABELS, type TaskActivity, TaskActivityState } from '@knowframe/shared'
import { App } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useTaskActivities } from '../api/task-activities.api'
import {
  initialReadState,
  isUnread,
  markAllRead,
  markRead,
  type FeedSnapshot,
  newlyFinished,
  parseReadState,
  snapshotFeed,
  type TaskReadState,
  taskLink,
} from '../task-center'

const STORAGE_KEY = 'knowframe.task-notifications'
/** 一次结束超过这么多个任务时只弹一条汇总通知 */
const TOAST_MAX_SEPARATE = 3

function loadReadState(): TaskReadState | null {
  try {
    return parseReadState(localStorage.getItem(workspaceStorageKey(STORAGE_KEY)))
  } catch {
    return null
  }
}

export interface TaskNotifications {
  running: TaskActivity[]
  finished: TaskActivity[]
  unreadCount: number
  isUnread: (activity: TaskActivity) => boolean
  isPending: boolean
  isError: boolean
  /** 计算相对时间用的当前时间：取服务端生成数据的时间，随轮询更新，与任务时间同一时钟 */
  now: number
  /** 打开任务详情并标记已读 */
  open: (activity: TaskActivity) => void
  markAllRead: () => void
}

export function useTaskNotifications(): TaskNotifications {
  const query = useTaskActivities()
  const feed = query.data
  const navigate = useNavigate()
  const { notification } = App.useApp()
  const [readState, setReadState] = useState<TaskReadState | null>(loadReadState)
  const previousFeed = useRef<FeedSnapshot | null>(null)

  // 第一次拿到数据时在渲染中定下基准时间（React 允许渲染中更新自身状态），不放进 effect 以免多渲染一轮
  if (!readState && feed) setReadState(initialReadState(feed.generatedAt))

  useEffect(() => {
    if (!readState) return
    try {
      localStorage.setItem(workspaceStorageKey(STORAGE_KEY), JSON.stringify(readState))
    } catch {
      // 无法写入存储时只是刷新后已读状态丢失
    }
  }, [readState])

  const open = useCallback(
    (activity: TaskActivity) => {
      setReadState(previous => (previous ? markRead(previous, [activity.key]) : previous))
      navigate(taskLink(activity))
    },
    [navigate],
  )

  useEffect(() => {
    if (!feed) return
    const previous = previousFeed.current
    previousFeed.current = snapshotFeed(feed)
    if (!previous) return
    const done = newlyFinished(previous, feed.finished)
    if (done.length > TOAST_MAX_SEPARATE) {
      const failed = done.filter(item => item.state === TaskActivityState.FAILED).length
      notification.info({
        key: `task-batch-${feed.generatedAt}`,
        title: `${done.length} 个后台任务已结束`,
        description:
          failed > 0 ? `其中 ${failed} 个失败，点击右上角铃铛查看` : '点击右上角铃铛查看',
      })
      return
    }
    for (const item of done) {
      const succeeded = item.state === TaskActivityState.SUCCEEDED
      const show = succeeded ? notification.success : notification.error
      show({
        key: item.key,
        title: `${TASK_ACTIVITY_KIND_LABELS[item.kind]}${succeeded ? '已完成' : '失败'}`,
        description: item.description ?? item.title,
        onClick: () => {
          notification.destroy(item.key)
          open(item)
        },
        style: { cursor: 'pointer' },
      })
    }
  }, [feed, notification, open])

  const unreadKeys = useMemo(
    () =>
      new Set(
        feed && readState
          ? feed.finished.filter(item => isUnread(item, readState)).map(item => item.key)
          : [],
      ),
    [feed, readState],
  )

  return {
    running: feed?.running ?? [],
    finished: feed?.finished ?? [],
    unreadCount: unreadKeys.size,
    isUnread: activity => unreadKeys.has(activity.key),
    isPending: query.isPending,
    isError: query.isError,
    now: feed ? Date.parse(feed.generatedAt) : 0,
    open,
    markAllRead: () => {
      if (!feed) return
      setReadState(previous =>
        markAllRead(
          previous ?? initialReadState(feed.generatedAt),
          feed.finished,
          feed.generatedAt,
        ),
      )
    },
  }
}
