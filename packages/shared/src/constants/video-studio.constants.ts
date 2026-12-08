/**
 * @file 视频工作室常量
 * @description 生成参数范围、画幅像素、输入长度上限（含发布文案、Hashtag 与创作依据）、上传限制、视频分析的标签与分镜数量范围，以及评分维度说明与预置标签；前后端共用同一份取值。
 */
import { RatingCriterionKey, VideoAspectRatio } from '../enums/video-studio.enum'

export const VIDEO_DURATION_MIN_SEC = 2
export const VIDEO_DURATION_MAX_SEC = 30
export const VIDEO_DURATION_OPTIONS = [5, 8, 10, 15, 20, 30] as const
export const VIDEO_DEFAULT_DURATION_SEC = 10
export const VIDEO_DEFAULT_ASPECT_RATIO: VideoAspectRatio = VideoAspectRatio.PORTRAIT

/** 各画幅的渲染像素 */
export const VIDEO_ASPECT_DIMENSIONS: Record<VideoAspectRatio, { width: number; height: number }> =
  {
    [VideoAspectRatio.PORTRAIT]: { width: 720, height: 1280 },
    [VideoAspectRatio.LANDSCAPE]: { width: 1280, height: 720 },
    [VideoAspectRatio.SQUARE]: { width: 720, height: 720 },
  }

export const VIDEO_MAX_INPUT_TEXT = 2000
export const VIDEO_MAX_TITLE = 60
export const VIDEO_MAX_SCRIPT = 6000
export const VIDEO_MAX_SHOT_VISUAL = 500
export const VIDEO_MAX_CAPTION = 84
export const VIDEO_MAX_SHOTS = 8
export const VIDEO_MAX_PROMPT = 4000
export const VIDEO_MAX_NEGATIVE_PROMPT = 2000
export const VIDEO_MAX_IMAGE_DESCRIPTION = 2000
export const VIDEO_MAX_REVISION_NOTE = 1000
/** 发布文案（发布到平台时填写的视频描述）长度上限，取 TikTok 描述上限 */
export const VIDEO_MAX_PUBLISH_COPY = 2200
/** 推荐 Hashtag 数量上限 */
export const VIDEO_MAX_HASHTAGS = 15
/** 创作依据中采用的开场钩子与创作思路的长度上限 */
export const VIDEO_MAX_HOOK_PATTERN = 300
export const VIDEO_MAX_CREATIVE_RATIONALE = 1000
/** 创作依据中引用编号（如 P1、T1、K1）的数量上限 */
export const VIDEO_MAX_CREATIVE_REFS = 20
/** 上传成片的标题与主题长度上限 */
export const VIDEO_MAX_RENDER_META = 120
/** 视频分析时填写的关注点长度上限 */
export const VIDEO_ANALYSIS_MAX_NOTE = 1000

/** 视频分析归纳的中文内容标签数量与长度范围 */
export const VIDEO_ANALYSIS_TAGS_MIN = 10
export const VIDEO_ANALYSIS_TAGS_MAX = 20
export const VIDEO_ANALYSIS_TAG_MAX_LENGTH = 20

/** 视频分析中剧本结构段落与分镜镜头的数量上限 */
export const VIDEO_ANALYSIS_MAX_SEGMENTS = 30
export const VIDEO_ANALYSIS_MAX_SHOTS = 60

/** 参考图片上限；前端会先压缩超过上限的照片 */
export const VIDEO_MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const VIDEO_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** 上传成片的上限与格式 */
export const VIDEO_MAX_UPLOAD_BYTES = 100 * 1024 * 1024
export const VIDEO_UPLOAD_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const

export interface RatingCriterion {
  key: RatingCriterionKey
  label: string
  description: string
}

/** 5 个评分维度，每项 1–5 分，不计算总分 */
export const RATING_CRITERIA: readonly RatingCriterion[] = [
  {
    key: RatingCriterionKey.HOOK,
    label: '开头吸引力',
    description: '前 3 秒是否抓人，开头钩子是否清楚',
  },
  {
    key: RatingCriterionKey.SCRIPT,
    label: '内容与脚本',
    description: '信息是否有价值，逻辑是否清楚，文案是否自然',
  },
  {
    key: RatingCriterionKey.VISUAL,
    label: '画面与字幕',
    description: '画面是否切题清晰，字幕是否准确易读',
  },
  {
    key: RatingCriterionKey.AUDIO,
    label: '配音与声音',
    description: '配音是否自然，背景音乐与音量是否合适',
  },
  {
    key: RatingCriterionKey.PACING,
    label: '节奏与时长',
    description: '节奏是否拖沓或过快，总时长是否合适',
  },
]

/** 各维度的预置标签，评分时也可以填写自定义标签 */
export const RATING_TAGS: Record<RatingCriterionKey, readonly string[]> = {
  [RatingCriterionKey.HOOK]: ['开头太慢', '钩子不清楚', '开头很抓人'],
  [RatingCriterionKey.SCRIPT]: ['信息量不足', '逻辑混乱', '文案生硬', '内容有价值'],
  [RatingCriterionKey.VISUAL]: ['画面跑题', '画质差', '字幕错误', '字幕难读', '画面精美'],
  [RatingCriterionKey.AUDIO]: ['配音机械', '语速不当', '背景音乐抢声', '音量不稳', '声音舒服'],
  [RatingCriterionKey.PACING]: ['节奏拖沓', '节奏太快', '时长过长', '时长过短', '节奏刚好'],
}

export const RATING_MIN_SCORE = 1
export const RATING_MAX_SCORE = 5
export const RATING_MAX_TAG_LENGTH = 32
export const RATING_MAX_TAGS = 20
export const RATING_MAX_COMMENT = 2000
export const RATING_MAX_RATER_ID = 64
export const RATING_DEFAULT_RATER_ID = 'local-user'
export const RATING_SUMMARY_DEFAULT_LIMIT = 500
export const RATING_SUMMARY_MAX_LIMIT = 1000
