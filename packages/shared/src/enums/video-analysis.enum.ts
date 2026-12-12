/**
 * @file 视频分析枚举
 * @description 定义参考/竞品视频分析任务的状态、补充分析维度、补充维度的突出程度与分析视频的来源。
 */

/** 分析状态：pending → analyzing → analyzed，失败为 failed；bot 校验状态单独记录 */
export const VideoAnalysisStatus = {
  PENDING: 'pending',
  ANALYZING: 'analyzing',
  ANALYZED: 'analyzed',
  FAILED: 'failed',
} as const
export type VideoAnalysisStatus = (typeof VideoAnalysisStatus)[keyof typeof VideoAnalysisStatus]

/** 视频分析的补充维度；剧本、运镜、产品是每次都分析的主维度，不在这里列出 */
export const VideoAnalysisAspect = {
  /** 视听包装：字幕样式、配乐音效、色调、特效与贴纸 */
  AUDIOVISUAL: 'audiovisual',
  /** 节奏剪辑：时长分配、剪辑频率、信息密度与完播设计 */
  PACING: 'pacing',
  /** 人物出镜：人设、表演方式、可信度与观众关系 */
  PERFORMER: 'performer',
  /** 爆款因素：情绪价值、互动设计与话题性，结合平台数据与评论 */
  VIRALITY: 'virality',
} as const
export type VideoAnalysisAspect = (typeof VideoAnalysisAspect)[keyof typeof VideoAnalysisAspect]

/** 补充维度在这条视频中的突出程度：high 表示是这条视频的主要亮点 */
export const AspectProminence = {
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
} as const
export type AspectProminence = (typeof AspectProminence)[keyof typeof AspectProminence]

/** 分析视频的来源：用户上传文件、用户填写链接，或爆款内容采集后自动分析 */
export const VideoAnalysisOrigin = {
  UPLOAD: 'upload',
  LINK: 'link',
  SOCIAL: 'social',
} as const
export type VideoAnalysisOrigin = (typeof VideoAnalysisOrigin)[keyof typeof VideoAnalysisOrigin]
