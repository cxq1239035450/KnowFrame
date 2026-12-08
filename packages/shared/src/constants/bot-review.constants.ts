/**
 * @file bot 校验常量
 * @description 各校验对象的评分维度（key、名称与评分说明）、名称与结论展示文字；后端用于组织 bot 提示词并校验返回的维度，前端用于展示评分表。
 */
import { ScorecardSubject, ScorecardVerdict } from '../enums/bot-review.enum'

export interface ScorecardDimensionSpec {
  key: string
  label: string
  description: string
}

/** 每个维度 0–10 分；总分 0–100 由 bot 综合给出 */
export const SCORECARD_DIMENSIONS: Record<ScorecardSubject, readonly ScorecardDimensionSpec[]> = {
  [ScorecardSubject.INTEL_COLLECTION]: [
    { key: 'relevance', label: '相关性', description: '资料是否紧扣采集关键词与所属行业' },
    { key: 'coverage', label: '覆盖度', description: '是否覆盖关键词的主要方面，有无明显遗漏' },
    { key: 'freshness', label: '时效性', description: '发布时间是否足够新，过期资料是否标注' },
    {
      key: 'extraction',
      label: '提取质量',
      description: '正文是否完整准确，有无广告、导航等噪音，来源链接是否有效',
    },
  ],
  [ScorecardSubject.INTEL_SOCIAL]: [
    {
      key: 'traceability',
      label: '数据可溯源',
      description: '视频链接是否真实可打开、属于标注的平台，播放与互动数据有无编造',
    },
    {
      key: 'industryRelevance',
      label: '行业相关性',
      description: '视频是否确实与采集的行业关键词或 Hashtag 相关，官方账号判断是否准确',
    },
    { key: 'popularity', label: '热度代表性', description: '是否是近期真正热门、有代表性的视频' },
    {
      key: 'platformCoverage',
      label: '平台覆盖',
      description: '是否覆盖要求的平台，缺失的平台是否说明原因',
    },
    {
      key: 'commentQuality',
      label: '评论样本',
      description: '评论样本是否来自原视频、能否支撑用户画像推断',
    },
  ],
  [ScorecardSubject.VIDEO_ANALYSIS]: [
    { key: 'accuracy', label: '准确性', description: '分析是否与视频实际内容一致，没有臆测' },
    {
      key: 'completeness',
      label: '完整性',
      description: '是否覆盖开头钩子、结构、画面、声音、节奏',
    },
    { key: 'insight', label: '洞察深度', description: '是否说清楚为什么有效，而不只是描述' },
    { key: 'actionability', label: '可借鉴性', description: '可借鉴点是否具体，能直接用于制作' },
    { key: 'evidence', label: '证据充分', description: '结论是否有时间码或画面依据' },
  ],
  [ScorecardSubject.VIDEO_SCRIPT]: [
    { key: 'hook', label: '开头钩子', description: '前 3 秒是否抓人，钩子是否清楚' },
    {
      key: 'platformFit',
      label: '平台适配',
      description: '时长、画幅、语气是否符合投放平台与位置',
    },
    {
      key: 'knowledgeUse',
      label: '知识运用',
      description: '是否合理使用知识库资料，事实是否有依据',
    },
    { key: 'clarity', label: '表达清晰', description: '信息是否清楚，分段与字幕是否易懂' },
    { key: 'compliance', label: '合规可信', description: '有无夸大、虚假或违规表述' },
  ],
}

export const SCORECARD_SUBJECT_LABELS: Record<ScorecardSubject, string> = {
  [ScorecardSubject.INTEL_COLLECTION]: '情报采集',
  [ScorecardSubject.INTEL_SOCIAL]: '爆款内容采集',
  [ScorecardSubject.VIDEO_ANALYSIS]: '视频分析',
  [ScorecardSubject.VIDEO_SCRIPT]: '视频脚本',
}

export const SCORECARD_VERDICT_LABELS: Record<ScorecardVerdict, string> = {
  [ScorecardVerdict.PASS]: '合格',
  [ScorecardVerdict.REVISE]: '需修改',
  [ScorecardVerdict.FAIL]: '不合格',
}

export const SCORECARD_MAX_SCORE = 100
export const SCORECARD_DIMENSION_MAX_SCORE = 10
