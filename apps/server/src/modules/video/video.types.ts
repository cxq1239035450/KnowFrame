/**
 * @file 视频模块类型
 * @description 定义制作队列任务的数据结构；所需资料由编排模块检索后传入，视频模块不直接访问知识库。
 */
import type { KnowledgeSearchHit } from '@knowframe/shared'

export interface VideoProduceJobData {
  taskId: string
  /** 制作轮次，首轮为 0，每次返工加 1 */
  round: number
  requirement: string
  materials: KnowledgeSearchHit[]
  /** 返工时上一轮审核提出的问题 */
  issues: string[]
}
