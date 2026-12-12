/**
 * @file 外贸视频预设枚举
 * @description 定义外贸视频的内容方向（产品展示 / 公司实力）、17 个内容预设、呈现形式、节奏、表达语气、运镜强度与结尾询盘动作；取值与《外贸视频内容、风格预设与连贯性设计规范 v1.1》一致。
 */

/** 内容方向：主要展示产品还是公司实力 */
export const VideoContentDirection = {
  PRODUCT: 'product',
  COMPANY: 'company',
} as const
export type VideoContentDirection =
  (typeof VideoContentDirection)[keyof typeof VideoContentDirection]

/** 外贸内容预设：产品展示 8 项、公司实力 8 项，以及跨方向的“产品＋实力展示” */
export const VideoTradePresetId = {
  PRODUCT_OVERVIEW: 'product_overview',
  PRODUCT_BENEFIT: 'product_benefit',
  PRODUCT_DETAILS: 'product_details',
  PRODUCT_OPERATION: 'product_operation',
  PRODUCT_SCENARIO: 'product_scenario',
  PRODUCT_COMPARISON: 'product_comparison',
  PRODUCT_TUTORIAL: 'product_tutorial',
  PRODUCT_CUSTOMIZATION: 'product_customization',
  COMPANY_OVERVIEW: 'company_overview',
  MANUFACTURING_STEP: 'manufacturing_step',
  QUALITY_INSPECTION: 'quality_inspection',
  ORDER_DELIVERY: 'order_delivery',
  PACKING_SHIPPING: 'packing_shipping',
  CUSTOMIZATION_CASE: 'customization_case',
  ENGINEER_FAQ: 'engineer_faq',
  CUSTOMER_CASE: 'customer_case',
  PRODUCT_WITH_PROOF: 'product_with_proof',
} as const
export type VideoTradePresetId = (typeof VideoTradePresetId)[keyof typeof VideoTradePresetId]

/** 呈现形式：怎样表达内容 */
export const VideoPrimaryFormat = {
  TALKING_HEAD: 'talking_head',
  EXPERIENCE_SHARE: 'experience_share',
  PRODUCT_SHOWCASE: 'product_showcase',
  SCENARIO_DEMO: 'scenario_demo',
  STORY_SHORT: 'story_short',
  PRINCIPLE_EXPLAINER: 'principle_explainer',
  TUTORIAL_STEPS: 'tutorial_steps',
  BRAND_DOCUMENTARY: 'brand_documentary',
} as const
export type VideoPrimaryFormat = (typeof VideoPrimaryFormat)[keyof typeof VideoPrimaryFormat]

/** 节奏 */
export const VideoPace = {
  SLOW: 'slow',
  MODERATE: 'moderate',
  FAST: 'fast',
} as const
export type VideoPace = (typeof VideoPace)[keyof typeof VideoPace]

/** 表达语气 */
export const VideoTone = {
  PROFESSIONAL: 'professional',
  FRIENDLY: 'friendly',
  HUMOROUS: 'humorous',
  WARM: 'warm',
  SUSPENSE: 'suspense',
} as const
export type VideoTone = (typeof VideoTone)[keyof typeof VideoTone]

/** 运镜强度 */
export const VideoCameraMotion = {
  STABLE: 'stable',
  MODERATE: 'moderate',
  ACTIVE: 'active',
} as const
export type VideoCameraMotion = (typeof VideoCameraMotion)[keyof typeof VideoCameraMotion]

/** 结尾询盘动作：一条视频只选一个 */
export const VideoInquiryCtaId = {
  REQUEST_SPEC_SHEET: 'request_spec_sheet',
  APPLICATION_SELECTION: 'application_selection',
  CUSTOMIZATION_INQUIRY: 'customization_inquiry',
  REQUEST_CATALOG: 'request_catalog',
  PROJECT_REQUIREMENTS: 'project_requirements',
} as const
export type VideoInquiryCtaId = (typeof VideoInquiryCtaId)[keyof typeof VideoInquiryCtaId]
