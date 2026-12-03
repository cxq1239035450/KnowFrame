/**
 * @file 情报模块事件
 * @description 定义采集完成与失败的领域事件名称及负载，供编排模块订阅。
 */

export const IntelEvent = {
  COLLECT_COMPLETED: 'intel.collect.completed',
  COLLECT_FAILED: 'intel.collect.failed',
} as const

export interface IntelCollectCompletedEvent {
  taskId: string
  /** 本次采集去重后的资料数 */
  itemCount: number
  /** 其中首次入库的资料数 */
  newItemCount: number
}

export interface IntelCollectFailedEvent {
  taskId: string
  reason: string
}
