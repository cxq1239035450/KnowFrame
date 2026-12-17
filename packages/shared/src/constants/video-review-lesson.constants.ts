/**
 * @file 审核经验常量
 * @description 审核经验整理的自动触发阈值、手动整理的最少问题数、单次整理的问题与经验上限、写脚本时注入的经验条数上限、建议状态键格式，以及经验分组、触发方式与运行状态的展示文字。
 */
import {
  VideoReviewLessonGroup,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
} from '../enums/video-review-lesson.enum'

/** 同一企业新增这么多条新版评分规则下的中、高严重度问题后自动整理一次 */
export const VIDEO_REVIEW_LESSON_AUTO_THRESHOLD = 20
/** 手动整理至少需要的问题数，太少时归纳不出可复用的经验 */
export const VIDEO_REVIEW_LESSON_MIN_ISSUES = 5
/** 单次整理最多交给 Agent 的问题数，超出时取最近的 */
export const VIDEO_REVIEW_LESSON_MAX_ISSUES = 200
/** 单次整理最多产出的经验条数 */
export const VIDEO_REVIEW_LESSON_MAX_LESSONS = 8
/** 单条经验规则的字数上限，写脚本时按条注入提示词 */
export const VIDEO_REVIEW_LESSON_RULE_MAX = 160
/** 写脚本时最多注入的已审批经验条数（取最近入库的），同时受提示词字数预算限制 */
export const VIDEO_REVIEW_LESSON_PROMPT_MAX = 8
/** 一次定向优化最多一并标为已处理的建议数，与审核问题上限一致并留有余量 */
export const VIDEO_REVIEW_SUGGESTION_KEYS_MAX = 50

/** 建议状态键：issue-<问题序号>，没有问题列表时为 dim-<维度 key> 或 summary */
export const VIDEO_REVIEW_SUGGESTION_KEY_PATTERN = /^(issue-\d{1,3}|dim-[A-Za-z]{1,40}|summary)$/

export const VIDEO_REVIEW_LESSON_GROUP_LABELS: Record<VideoReviewLessonGroup, string> = {
  [VideoReviewLessonGroup.MATERIALS]: '素材',
  [VideoReviewLessonGroup.SCRIPT]: '剧本',
  [VideoReviewLessonGroup.CAMERA]: '运镜',
}

export const VIDEO_REVIEW_LESSON_TRIGGER_LABELS: Record<VideoReviewLessonTrigger, string> = {
  [VideoReviewLessonTrigger.AUTO]: '自动',
  [VideoReviewLessonTrigger.MANUAL]: '手动',
}

export const VIDEO_REVIEW_LESSON_STATUS_LABELS: Record<VideoReviewLessonRunStatus, string> = {
  [VideoReviewLessonRunStatus.PENDING]: '排队中',
  [VideoReviewLessonRunStatus.RUNNING]: '整理中',
  [VideoReviewLessonRunStatus.COMPLETED]: '已完成',
  [VideoReviewLessonRunStatus.FAILED]: '失败',
}
