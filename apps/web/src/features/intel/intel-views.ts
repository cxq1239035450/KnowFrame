/**
 * @file 情报中心视图说明
 * @description 情报中心各子视图（热点资讯、爆款内容、用户画像、采集批次、行业采集配置）在页头展示的标题与一句话说明，用运营人员的语言描述在该视图里做什么；纯数据。
 */
import type { IntelTab } from './hooks/useIntelParams'

export interface IntelViewMeta {
  title: string
  description: string
}

export const INTEL_VIEW_META: Record<IntelTab, IntelViewMeta> = {
  news: {
    title: '热点资讯',
    description: '浏览按关键词采集到的行业资讯，核对来源与发布时间，挑选可用于选题的素材。',
  },
  videos: {
    title: '爆款内容',
    description: '查看各平台版位的爆款内容与互动数据，找出值得拆解和借鉴的视频。',
  },
  personas: {
    title: '用户画像',
    description: '查看根据爆款内容评论与互动推断的目标用户画像，确认后提交入库审批。',
  },
  collections: {
    title: '采集批次',
    description: '发起热点资讯或爆款内容采集，跟踪每个批次的进度、bot 校验结果与爆款规律总结。',
  },
  topics: {
    title: '行业采集配置',
    description:
      '维护每个行业要采集的关键词、Hashtag、版位、市场与语言，每日定时采集按这些配置执行。',
  },
}
