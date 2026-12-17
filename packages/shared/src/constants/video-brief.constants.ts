/**
 * @file 对话创建脚本常量
 * @description 定义对话创建脚本的创意方向数量与长度上限、写入脚本提示词的创意要点长度上限，以及脚本要点各字段的中文名称（要点卡片与 Agent 提示词共用）。
 */
import type { VideoBriefFieldKey } from '../schemas/video-brief.schema'

/** 创意要点（选定的创意方向与对话中确认的要求）写入生成任务的最大字符数 */
export const VIDEO_MAX_CREATIVE_BRIEF = 2000

/** 一次最多给出的创意方向数 */
export const VIDEO_BRIEF_MAX_DIRECTIONS = 3

/** 创意方向标题、开头钩子、结构步骤与卖点的最大字符数 */
export const VIDEO_BRIEF_DIRECTION_TITLE_MAX = 40
export const VIDEO_BRIEF_DIRECTION_HOOK_MAX = 200
export const VIDEO_BRIEF_DIRECTION_STEP_MAX = 120
export const VIDEO_BRIEF_DIRECTION_POINT_MAX = 80

/** 创意方向结构步骤与卖点的数量上限 */
export const VIDEO_BRIEF_DIRECTION_MAX_STEPS = 8
export const VIDEO_BRIEF_DIRECTION_MAX_POINTS = 6

/** Agent 说明提案理由的最大字符数 */
export const VIDEO_BRIEF_RATIONALE_MAX = 300

export const VIDEO_BRIEF_FIELD_LABELS: Record<VideoBriefFieldKey, string> = {
  inputText: '文案与卖点',
  durationSec: '时长',
  aspectRatio: '画幅',
  placement: '投放位置',
  market: '目标市场',
  outputLanguage: '输出语言',
  contentStyle: '内容风格',
  visualStyle: '画面风格',
  topicId: '行业',
  clipAudio: '原生声音',
  captionsEnabled: '烧录字幕',
  contentTemplate: '创作模板',
  presetId: '外贸预设',
  contentDirection: '内容方向',
  primaryFormat: '呈现形式',
  pace: '节奏',
  tone: '语气',
  cameraMotion: '运镜',
  targetBuyer: '目标采购商',
  coreMessage: '核心信息',
  ctaId: '询盘动作',
  characterIds: '角色',
  clipSplitMode: '生成方式',
  clipGuideMode: '引导方式',
  clipModel: '镜头模型',
  creativeBrief: '补充要求',
}
