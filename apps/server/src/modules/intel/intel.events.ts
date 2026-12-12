/**
 * @file 情报模块领域事件
 * @description 情报模块对外发布的事件定义：爆款内容批次采集完成并写入内容后发布，带上本批次首次采集到的内容 id 与批次记录的补充维度，供首页 worker 发起爆款内容的自动拆解（视频分析）。事件只在执行采集的 worker 进程内发布，订阅方需注册在同一进程；订阅方失败不影响采集流程。
 */
import type { VideoAnalysisAspect } from '@knowframe/shared'

export const IntelEvent = {
  SOCIAL_COLLECTED: 'intel.social.collected',
} as const

export interface IntelSocialCollectedEvent {
  collectionId: string
  /** 本批次首次采集到的内容 id（之前批次已采集过的内容不在其中） */
  newVideoIds: string[]
  /** 自动拆解时分析的补充维度（剧本、运镜、产品总是分析） */
  analysisAspects: VideoAnalysisAspect[]
}
