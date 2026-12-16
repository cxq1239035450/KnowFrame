/**
 * @file 情报中心视图说明
 * @description 情报中心各子视图（热点资讯、爆款内容、用户画像、采集批次、行业采集配置）在页头展示的标题、一句话说明与收进问号提示的补充说明，用运营人员的语言描述在该视图里做什么；纯数据。
 */
import type { IntelTab } from './hooks/useIntelParams'

export interface IntelViewMeta {
  title: string
  /** 页头的一句话说明 */
  description: string
  /** 较长的补充说明，放在问号提示中 */
  help?: string
}

export const INTEL_VIEW_META: Record<IntelTab, IntelViewMeta> = {
  news: {
    title: '热点资讯',
    description: '挑选可用于选题的行业资讯，一键带入脚本创作。',
    help: '资讯按行业采集配置或手动采集的关键词获得，可核对来源与发布时间；资讯所在批次的入库候选在入库审批中处理。',
  },
  videos: {
    title: '爆款内容',
    description: '找出值得拆解和借鉴的爆款视频。',
    help: '展示各平台版位的爆款内容与互动数据，可在视频分析中打开逐条拆解。',
  },
  personas: {
    title: '用户画像',
    description: '查看由爆款内容推断的目标用户画像。',
    help: '用户画像由 Agent 根据各版位爆款内容的评论与互动推断，不是平台统计数据；画像提交入库审批，人工通过后才写入知识库。',
  },
  collections: {
    title: '采集批次',
    description: '发起采集并跟踪每个批次的结果。',
    help: '每个批次会经过 bot 校验，爆款内容批次还会归纳爆款规律总结；完成后可查看本批结果并去入库审批。',
  },
  topics: {
    title: '行业采集配置',
    description: '维护每个行业要采集的关键词与版位。',
    help: '配置包含关键词、Hashtag、版位、市场、语言与定时设置，定时采集按各配置的频率与执行时间执行，也可以按某份配置立即采集。',
  },
}
