/**
 * @file 视频创作模板常量
 * @description 每个创作模板的名称、说明与流程规则（是否需要产品三视图、是否允许外贸预设、脚本提示词与审核口径），以及新任务默认模板、历史任务回填模板和按请求推断模板的纯函数；前后端共用同一套规则。
 */
import { VideoContentTemplate } from '../enums/video-content-template.enum'

/** 新建任务未指定模板也没有外贸预设时使用 */
export const VIDEO_DEFAULT_CONTENT_TEMPLATE: VideoContentTemplate = VideoContentTemplate.FREE
/** 引入模板之前创建的任务一律按外贸产品流程处理，保持原有的三视图门槛 */
export const VIDEO_LEGACY_CONTENT_TEMPLATE: VideoContentTemplate =
  VideoContentTemplate.TRADE_PRODUCT

export interface VideoContentTemplateDescriptor {
  readonly id: VideoContentTemplate
  readonly label: string
  readonly description: string
  /** 生成视频前必须确认产品三视图设定图 */
  readonly requiresProductSheet: boolean
  /** 可以选择外贸预设与外贸选项 */
  readonly allowsTradePreset: boolean
  /** 脚本提示词套用外贸编导规则还是通用短视频规则 */
  readonly scriptPolicy: 'trade' | 'free'
  /** 脚本审核使用外贸口径（询盘动作、真实证据）还是通用口径 */
  readonly reviewRubric: 'trade' | 'general'
}

export const VIDEO_CONTENT_TEMPLATES: readonly VideoContentTemplateDescriptor[] = [
  {
    id: VideoContentTemplate.TRADE_PRODUCT,
    label: '外贸产品',
    description:
      '按外贸预设的段落结构、询盘动作与企业画像写脚本；产品三视图设定图确认后才能生成视频。',
    requiresProductSheet: true,
    allowsTradePreset: true,
    scriptPolicy: 'trade',
    reviewRubric: 'trade',
  },
  {
    id: VideoContentTemplate.FREE,
    label: '自由创作',
    description: '不套外贸结构，也不需要产品三视图，按文案与参考图自由创作。',
    requiresProductSheet: false,
    allowsTradePreset: false,
    scriptPolicy: 'free',
    reviewRubric: 'general',
  },
]

export function getVideoContentTemplate(id: VideoContentTemplate): VideoContentTemplateDescriptor {
  const template = VIDEO_CONTENT_TEMPLATES.find(item => item.id === id)
  if (!template) throw new Error(`不支持的创作模板：${id}`)
  return template
}

/** 显式模板优先；只传外贸预设的旧客户端按外贸产品处理，都没有时用默认模板 */
export function resolveVideoContentTemplate(input: {
  contentTemplate?: VideoContentTemplate | null
  presetId?: string | null
}): VideoContentTemplate {
  if (input.contentTemplate) return input.contentTemplate
  return input.presetId ? VideoContentTemplate.TRADE_PRODUCT : VIDEO_DEFAULT_CONTENT_TEMPLATE
}
