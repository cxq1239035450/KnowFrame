/**
 * @file 后台任务通知展示配置与纯函数
 * @description 通知铃铛用到的纯函数：任务动态到详情页地址的映射、已读状态（基准时间之前结束的都算已读，之后结束的按 key 单独标记；保存在 localStorage）的读写与未读判断、两次轮询之间刚结束的任务（含轮询间隔内开始又结束的），以及任务状态的展示配置。
 */
import { type TaskActivity, TaskActivityKind, TaskActivityState } from '@knowframe/shared'
import { z } from 'zod'

/** 单独标记为已读的 key 最多保留这么多条，超出时丢弃最早的 */
export const READ_KEYS_MAX = 500

export function taskLink(activity: TaskActivity): string {
  const id = encodeURIComponent(activity.targetId)
  switch (activity.kind) {
    case TaskActivityKind.INTEL_COLLECTION:
    case TaskActivityKind.TREND_SUMMARY:
      return `/intel?tab=collections&collection=${id}`
    case TaskActivityKind.AUDIENCE_PERSONA:
      return '/intel?tab=personas'
    case TaskActivityKind.VIDEO_ANALYSIS:
      return `/video-analysis?analysis=${id}`
    case TaskActivityKind.VIDEO_SCRIPT:
    case TaskActivityKind.VIDEO_RENDER:
      return `/video-studio?tab=generate&generation=${id}`
    case TaskActivityKind.VIDEO_PUBLICATION:
      return `/video-studio?tab=publish&publishRender=${id}`
    case TaskActivityKind.KNOWLEDGE_ASSESSMENT:
      return `/knowledge-approvals?candidate=${id}`
  }
}

const ReadStateSchema = z.object({
  since: z.iso.datetime(),
  keys: z.array(z.string()),
})
export type TaskReadState = z.infer<typeof ReadStateSchema>

export function parseReadState(raw: string | null): TaskReadState | null {
  if (!raw) return null
  try {
    const parsed = ReadStateSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** 第一次使用时以服务端时间为基准，之前结束的任务不算未读 */
export function initialReadState(generatedAt: string): TaskReadState {
  return { since: generatedAt, keys: [] }
}

export function isUnread(activity: TaskActivity, state: TaskReadState): boolean {
  return (
    activity.state !== TaskActivityState.RUNNING &&
    Date.parse(activity.updatedAt) > Date.parse(state.since) &&
    !state.keys.includes(activity.key)
  )
}

export function markRead(state: TaskReadState, keys: readonly string[]): TaskReadState {
  const added = keys.filter(key => !state.keys.includes(key))
  if (added.length === 0) return state
  return { since: state.since, keys: [...state.keys, ...added].slice(-READ_KEYS_MAX) }
}

/**
 * 全部已读：基准时间前移到这次数据的生成时间；当前列表里的 key 也记下，
 * 之后它们的更新时间变化（例如修改发布文案）也不会重新变成未读
 */
export function markAllRead(
  state: TaskReadState,
  finished: readonly TaskActivity[],
  generatedAt: string,
): TaskReadState {
  const since = Date.parse(generatedAt) > Date.parse(state.since) ? generatedAt : state.since
  return {
    since,
    keys: [...new Set([...state.keys, ...finished.map(item => item.key)])].slice(-READ_KEYS_MAX),
  }
}

/** 上一次轮询的结果，用来判断这一次哪些任务是刚结束的 */
export interface FeedSnapshot {
  generatedAt: string
  runningKeys: ReadonlySet<string>
  finishedKeys: ReadonlySet<string>
}

export function snapshotFeed(feed: {
  generatedAt: string
  running: readonly TaskActivity[]
  finished: readonly TaskActivity[]
}): FeedSnapshot {
  return {
    generatedAt: feed.generatedAt,
    runningKeys: new Set(feed.running.map(item => item.key)),
    finishedKeys: new Set(feed.finished.map(item => item.key)),
  }
}

/**
 * 两次轮询之间结束的任务：上一次还在运行，或在上一次之后才结束（几秒内跑完的任务轮询看不到运行中）；
 * 上一次已经在已结束列表里的不算
 */
export function newlyFinished(
  previous: FeedSnapshot,
  finished: readonly TaskActivity[],
): TaskActivity[] {
  const since = Date.parse(previous.generatedAt)
  return finished.filter(
    item =>
      !previous.finishedKeys.has(item.key) &&
      (previous.runningKeys.has(item.key) || Date.parse(item.updatedAt) > since),
  )
}

export const TASK_STATE_META: Record<
  TaskActivityState,
  { label: string; color: 'processing' | 'success' | 'error' }
> = {
  [TaskActivityState.RUNNING]: { label: '运行中', color: 'processing' },
  [TaskActivityState.SUCCEEDED]: { label: '已完成', color: 'success' },
  [TaskActivityState.FAILED]: { label: '失败', color: 'error' },
}
