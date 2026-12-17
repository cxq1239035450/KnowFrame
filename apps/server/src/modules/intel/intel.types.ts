/**
 * @file 情报模块类型
 * @description 定义 intel 队列中采集、bot 校验、用户画像推断、爆款规律总结与定时采集检查任务的数据结构及确定性 jobId。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'
import type { IntelSourceType } from '@knowframe/shared'

export interface IntelCollectJobData extends WorkspaceJobData {
  collectionId: string
  keywords: string[]
  sourceTypes: IntelSourceType[]
}

/** attempt 与采集批次的 reviewAttempt 一致时才写回校验结果 */
export interface IntelReviewJobData extends WorkspaceJobData {
  collectionId: string
  attempt: number
}

export interface IntelCollectJobResult {
  collectionId: string
  itemCount: number
  newItemCount: number
  /** 采集批次已不在采集中（已失败或已处理过）时为 true */
  skipped: boolean
}

export interface IntelReviewJobResult {
  collectionId: string
  candidateCount: number
  skipped: boolean
}

export function collectJobId(collection: { id: string }): string {
  return `${collection.id}-collect`
}

export const socialCollectKey = (collectionId: string): string => `${collectionId}-social`

export function reviewJobId(collectionId: string, attempt: number): string {
  return `${collectionId}-review-${attempt}`
}

/** 每个画像版本只推断一次，重复投递按 jobId 去重 */
export interface IntelPersonaJobData extends WorkspaceJobData {
  personaId: string
}

export interface IntelPersonaJobResult {
  personaId: string
  candidateId: string | null
  /** 画像已不在推断中且无需补交入库审批时为 true */
  skipped: boolean
}

export function personaJobId(personaId: string): string {
  return `${personaId}-persona`
}

/** attempt 与采集批次的 summaryAttempt 一致时才写回总结 */
export interface IntelSummaryJobData extends WorkspaceJobData {
  collectionId: string
  attempt: number
}

export interface IntelSummaryJobResult {
  collectionId: string
  candidateId: string | null
  /** 总结已过期或不在生成中且无需补交入库审批时为 true */
  skipped: boolean
}

export function summaryJobId(collectionId: string, attempt: number): string {
  return `${collectionId}-summary-${attempt}`
}

/** 定时检查任务由 BullMQ job scheduler 每分钟产生，到期判断取计划触发时刻 */
export type IntelScheduleJobData = Record<string, never>

export interface IntelScheduleJobResult {
  /** 本轮检查的计划触发时刻 */
  firedAt: string
  /** 本次运行创建或复用的采集批次 id */
  collectionIds: string[]
}
