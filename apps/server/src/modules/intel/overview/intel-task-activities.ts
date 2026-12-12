/**
 * @file 情报中心任务动态
 * @description 把采集批次（采集与 Bot 校验）、爆款规律总结与用户画像推断的记录转换为通知铃铛的任务动态（纯函数）：运行中、成功或失败，附检索词、数量或失败原因。
 */
import {
  AppSection,
  AudiencePersonaStatus,
  findOutputLanguage,
  findPublishMarket,
  IntelCollectionKind,
  IntelCollectionStatus,
  type OutputLanguage,
  type PublishMarket,
  SOCIAL_PLACEMENT_LABELS,
  type SocialPlacement,
  type TaskActivity,
  TaskActivityKind,
  TaskActivityState,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { excerpt, toTaskActivity } from '@utils/task-activity.util'
import { COLLECTION_KIND_LABELS } from './intel-overview'

export interface CollectionTaskRow {
  id: string
  kind: IntelCollectionKind
  status: IntelCollectionStatus
  keywords: string[]
  hashtags: string[]
  itemCount: number
  newItemCount: number
  error: string | null
  summaryStatus: TrendSummaryStatus
  summaryAttempt: number
  summaryError: string | null
  createdAt: Date
  updatedAt: Date
}

export interface PersonaTaskRow {
  id: string
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
  status: AudiencePersonaStatus
  error: string | null
  createdAt: Date
  updatedAt: Date
}

const TERMS_SHOWN = 3
const ERROR_CHARS = 60

const failure = (error: string | null): string =>
  `失败：${excerpt(error || '未知原因', ERROR_CHARS)}`

function termsOf(row: CollectionTaskRow): string {
  const terms = [...row.keywords, ...row.hashtags].slice(0, TERMS_SHOWN)
  return terms.length > 0 ? terms.join('、') : '未填写关键词'
}

const COLLECTION_STATES: Record<IntelCollectionStatus, TaskActivityState> = {
  [IntelCollectionStatus.COLLECTING]: TaskActivityState.RUNNING,
  [IntelCollectionStatus.REVIEWING]: TaskActivityState.RUNNING,
  [IntelCollectionStatus.COMPLETED]: TaskActivityState.SUCCEEDED,
  [IntelCollectionStatus.FAILED]: TaskActivityState.FAILED,
}

function collectionStatusText(row: CollectionTaskRow): string {
  switch (row.status) {
    case IntelCollectionStatus.COLLECTING:
      return '采集中'
    case IntelCollectionStatus.REVIEWING:
      return 'Bot 校验中'
    case IntelCollectionStatus.COMPLETED:
      return `已完成，共 ${row.itemCount} 条（新增 ${row.newItemCount}）`
    case IntelCollectionStatus.FAILED:
      return failure(row.error)
  }
}

export function collectionTask(row: CollectionTaskRow): TaskActivity {
  return toTaskActivity({
    key: `${TaskActivityKind.INTEL_COLLECTION}-${row.id}`,
    kind: TaskActivityKind.INTEL_COLLECTION,
    state: COLLECTION_STATES[row.status],
    section: AppSection.INTEL,
    targetId: row.id,
    title: COLLECTION_KIND_LABELS[row.kind],
    description: `${termsOf(row)} · ${collectionStatusText(row)}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

/** 没有提交过总结（none）的批次不算任务 */
export function trendSummaryTask(row: CollectionTaskRow): TaskActivity | null {
  if (row.summaryStatus === TrendSummaryStatus.NONE) return null
  const state =
    row.summaryStatus === TrendSummaryStatus.GENERATING
      ? TaskActivityState.RUNNING
      : row.summaryStatus === TrendSummaryStatus.COMPLETED
        ? TaskActivityState.SUCCEEDED
        : TaskActivityState.FAILED
  const status =
    state === TaskActivityState.RUNNING
      ? '总结中'
      : state === TaskActivityState.SUCCEEDED
        ? '已完成'
        : failure(row.summaryError)
  return toTaskActivity({
    key: `${TaskActivityKind.TREND_SUMMARY}-${row.id}-${row.summaryAttempt}`,
    kind: TaskActivityKind.TREND_SUMMARY,
    state,
    section: AppSection.INTEL,
    targetId: row.id,
    title: '爆款规律总结',
    description: `${termsOf(row)} · ${status}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

const PERSONA_STATES: Record<AudiencePersonaStatus, TaskActivityState> = {
  [AudiencePersonaStatus.GENERATING]: TaskActivityState.RUNNING,
  [AudiencePersonaStatus.COMPLETED]: TaskActivityState.SUCCEEDED,
  [AudiencePersonaStatus.FAILED]: TaskActivityState.FAILED,
}

export function personaTask(row: PersonaTaskRow): TaskActivity {
  const scope = [
    SOCIAL_PLACEMENT_LABELS[row.placement],
    findPublishMarket(row.market)?.label ?? row.market,
    ...(row.language ? [findOutputLanguage(row.language)?.label ?? row.language] : []),
  ].join(' · ')
  const state = PERSONA_STATES[row.status]
  const status =
    state === TaskActivityState.RUNNING
      ? '推断中'
      : state === TaskActivityState.SUCCEEDED
        ? '已完成'
        : failure(row.error)
  return toTaskActivity({
    key: `${TaskActivityKind.AUDIENCE_PERSONA}-${row.id}`,
    kind: TaskActivityKind.AUDIENCE_PERSONA,
    state,
    section: AppSection.INTEL,
    targetId: row.id,
    title: '用户画像推断',
    description: `${scope} · ${status}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}
