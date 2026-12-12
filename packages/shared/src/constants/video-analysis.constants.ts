/**
 * @file 视频分析常量
 * @description 视频分析补充维度（视听包装、节奏剪辑、人物出镜、爆款因素）的名称、说明与默认取值，突出程度与分析来源的名称，以及关键帧数量上限；前后端共用同一份取值。
 */
import {
  AspectProminence,
  VideoAnalysisAspect,
  VideoAnalysisOrigin,
} from '../enums/video-analysis.enum'

/** 补充维度的展示顺序，也是未指定时的默认取值（全部分析） */
export const ALL_VIDEO_ANALYSIS_ASPECTS: readonly VideoAnalysisAspect[] = [
  VideoAnalysisAspect.AUDIOVISUAL,
  VideoAnalysisAspect.PACING,
  VideoAnalysisAspect.PERFORMER,
  VideoAnalysisAspect.VIRALITY,
]

export const VIDEO_ANALYSIS_ASPECT_LABELS: Record<VideoAnalysisAspect, string> = {
  [VideoAnalysisAspect.AUDIOVISUAL]: '视听包装',
  [VideoAnalysisAspect.PACING]: '节奏剪辑',
  [VideoAnalysisAspect.PERFORMER]: '人物出镜',
  [VideoAnalysisAspect.VIRALITY]: '爆款因素',
}

export const VIDEO_ANALYSIS_ASPECT_DESCRIPTIONS: Record<VideoAnalysisAspect, string> = {
  [VideoAnalysisAspect.AUDIOVISUAL]: '字幕样式、配乐与音效、色调、特效与贴纸',
  [VideoAnalysisAspect.PACING]: '时长分配、剪辑频率、信息密度、完播设计',
  [VideoAnalysisAspect.PERFORMER]: '人设、表演方式、可信度、与观众的关系',
  [VideoAnalysisAspect.VIRALITY]: '情绪价值、互动设计、话题性，结合平台数据与评论',
}

export const ASPECT_PROMINENCE_LABELS: Record<AspectProminence, string> = {
  [AspectProminence.HIGH]: '突出',
  [AspectProminence.MEDIUM]: '一般',
  [AspectProminence.LOW]: '不明显',
}

/** 突出程度从高到低的排序权重 */
export const ASPECT_PROMINENCE_ORDER: Record<AspectProminence, number> = {
  [AspectProminence.HIGH]: 0,
  [AspectProminence.MEDIUM]: 1,
  [AspectProminence.LOW]: 2,
}

export const VIDEO_ANALYSIS_ORIGIN_LABELS: Record<VideoAnalysisOrigin, string> = {
  [VideoAnalysisOrigin.UPLOAD]: '上传',
  [VideoAnalysisOrigin.LINK]: '链接',
  [VideoAnalysisOrigin.SOCIAL]: '爆款内容',
}

/** 按镜头抽帧时的关键帧总数上限 */
export const VIDEO_ANALYSIS_MAX_FRAMES = 32

/** 按 socialVideoIds 批量查询分析时一次最多的 id 数 */
export const VIDEO_ANALYSIS_MAX_SOCIAL_IDS = 100
