/**
 * @file 知识库队列任务数据
 * @description 定义 knowledge 队列中 Wiki 发布与入库候选评估任务的数据结构。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'
import type { ArchiveWorkInput } from './ingest/knowledge-ingest.service'

/** 入库候选评估任务；attempt 与候选的 assessAttempt 一致时才写回结果 */
export interface KnowledgeAssessJobData extends WorkspaceJobData {
  candidateId: string
  attempt: number
}

/** 发布任务携带完整的归档内容，worker 无需再查任务表 */
export type WikiPublishJobData = ArchiveWorkInput & WorkspaceJobData
