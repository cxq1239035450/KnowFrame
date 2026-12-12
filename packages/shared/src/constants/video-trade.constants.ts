/**
 * @file 外贸视频预设常量
 * @description 外贸内容预设元数据（名称、用途、所属方向、是否首屏快捷卡片、固定段落结构、最低素材要求、默认呈现形式与画面风格、建议时长、默认询盘动作、是否必须有真实实拍证据）、呈现形式、节奏、表达语气、运镜强度的中文名与提示词说明，以及询盘动作的中英文话术；按规范 v1.1 第十四至十九节整理，前后端共用。
 */
import {
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '../enums/video-trade.enum'

/** 本条核心信息与目标采购商的长度上限 */
export const VIDEO_MAX_CORE_MESSAGE = 300
export const VIDEO_MAX_TARGET_BUYER = 200
/** 外贸预设下推荐 Hashtag 的数量范围（B 端采购相关） */
export const VIDEO_TRADE_HASHTAGS = { min: 3, max: 5 } as const

export interface VideoTradePreset {
  id: VideoTradePresetId
  label: string
  /** 一句话用途说明 */
  purpose: string
  /** 可出现在哪些内容方向的入口；第一项为默认方向 */
  directions: readonly VideoContentDirection[]
  /** 是否为首屏 6 张快捷卡片之一 */
  quick: boolean
  /** 固定内容结构，脚本按顺序组织段落 */
  structure: readonly string[]
  /** 最低素材要求 */
  materials: string
  defaultFormat: VideoPrimaryFormat
  /** 默认画面风格，取 VIDEO_VISUAL_STYLE_PRESETS 中的名称 */
  defaultVisualStyle: string
  /** 建议成片时长区间（秒），不等于单次模型生成时长 */
  durationRange: readonly [number, number]
  defaultCtaId: VideoInquiryCtaId
  /** 工厂、检测、出货、案例等需真实实拍证据；AI 画面只能当示意，不能冒充公司实际能力 */
  requiresLiveEvidence: boolean
}

const P = VideoContentDirection.PRODUCT
const C = VideoContentDirection.COMPANY
const STUDIO = '商业棚拍'
const NATURAL = '自然写实'
const DOCUMENTARY = '纪实摄影'

export const VIDEO_TRADE_PRESETS: readonly VideoTradePreset[] = [
  {
    id: VideoTradePresetId.PRODUCT_OVERVIEW,
    label: '产品快速展示',
    purpose: '一眼看懂产品是什么、用在哪里',
    directions: [P],
    quick: true,
    structure: ['产品全貌', '名称与用途', '一个特点', '应用'],
    materials: '产品图、用途、特点',
    defaultFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    defaultVisualStyle: STUDIO,
    durationRange: [10, 20],
    defaultCtaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_BENEFIT,
    label: '核心卖点介绍',
    purpose: '把一个卖点讲透',
    directions: [P],
    quick: true,
    structure: ['采购关注的问题', '相关细节', '解决方式', '适用条件'],
    materials: '细节图、已确认的功能资料',
    defaultFormat: VideoPrimaryFormat.SCENARIO_DEMO,
    defaultVisualStyle: NATURAL,
    durationRange: [15, 30],
    defaultCtaId: VideoInquiryCtaId.APPLICATION_SELECTION,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_DETAILS,
    label: '产品细节展示',
    purpose: '用三个细节展示做工与价值',
    directions: [P],
    quick: false,
    structure: ['产品全貌', '三个细节', '各自价值', '定格'],
    materials: '多角度与局部图片',
    defaultFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    defaultVisualStyle: STUDIO,
    durationRange: [15, 25],
    defaultCtaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_OPERATION,
    label: '产品如何工作',
    purpose: '展示产品的操作与工作过程',
    directions: [P],
    quick: false,
    structure: ['初始状态', '操作', '工作过程', '结果'],
    materials: '操作素材、结构资料',
    defaultFormat: VideoPrimaryFormat.PRINCIPLE_EXPLAINER,
    defaultVisualStyle: STUDIO,
    durationRange: [20, 40],
    defaultCtaId: VideoInquiryCtaId.APPLICATION_SELECTION,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_SCENARIO,
    label: '放进客户的场景',
    purpose: '展示产品在客户具体环境中的用途',
    directions: [P],
    quick: false,
    structure: ['使用环境', '问题', '使用产品', '带来的便利'],
    materials: '产品图、明确的应用场景',
    defaultFormat: VideoPrimaryFormat.SCENARIO_DEMO,
    defaultVisualStyle: NATURAL,
    durationRange: [15, 30],
    defaultCtaId: VideoInquiryCtaId.APPLICATION_SELECTION,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_COMPARISON,
    label: '两款怎么选',
    purpose: '用同一比较条件说明两款产品的差异与适用对象',
    directions: [P],
    quick: false,
    structure: ['用途', '关键差异', '各自适用对象', '选型资料'],
    materials: '两款产品的可比资料',
    defaultFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    defaultVisualStyle: STUDIO,
    durationRange: [20, 35],
    defaultCtaId: VideoInquiryCtaId.APPLICATION_SELECTION,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_TUTORIAL,
    label: '安装使用三步走',
    purpose: '讲清安装、操作或维护步骤',
    directions: [P],
    quick: false,
    structure: ['使用条件', '步骤一', '步骤二', '步骤三', '注意事项'],
    materials: '操作素材、说明书',
    defaultFormat: VideoPrimaryFormat.TUTORIAL_STEPS,
    defaultVisualStyle: NATURAL,
    durationRange: [20, 45],
    defaultCtaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_CUSTOMIZATION,
    label: '定制合作介绍',
    purpose: '说明实际可提供的定制项与选项',
    directions: [P],
    quick: true,
    structure: ['标准产品', '可定制项', '可选方案', '需求提问'],
    materials: '实际可提供的定制资料',
    defaultFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    defaultVisualStyle: STUDIO,
    durationRange: [15, 30],
    defaultCtaId: VideoInquiryCtaId.CUSTOMIZATION_INQUIRY,
    requiresLiveEvidence: false,
  },
  {
    id: VideoTradePresetId.PRODUCT_WITH_PROOF,
    label: '产品＋实力展示',
    purpose: '介绍产品的一个采购关注点，并用相关的生产或检测实拍作证据',
    directions: [P, C],
    quick: true,
    structure: ['产品及用途', '一个采购关注点', '相关加工、装配、检测或包装证据', '明确的下一步'],
    materials: '产品资料与对应的实拍证据',
    defaultFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    defaultVisualStyle: STUDIO,
    durationRange: [20, 40],
    defaultCtaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.COMPANY_OVERVIEW,
    label: '30 秒认识我们',
    purpose: '介绍公司定位、主营与制造或服务能力',
    directions: [C],
    quick: false,
    structure: ['公司定位', '主营产品', '制造或服务能力', '合作入口'],
    materials: '公司、产品、车间实拍及资料',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [25, 40],
    defaultCtaId: VideoInquiryCtaId.REQUEST_CATALOG,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.MANUFACTURING_STEP,
    label: '生产过程展示',
    purpose: '用一个生产环节展示制造实力',
    directions: [C],
    quick: true,
    structure: ['加工对象', '操作过程', '关键控制点', '结果'],
    materials: '工序实拍、已确认的说明',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [15, 30],
    defaultCtaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.QUALITY_INSPECTION,
    label: '质量检测展示',
    purpose: '展示出厂前的检验项目、过程与判定依据',
    directions: [C],
    quick: true,
    structure: ['检验项目', '检验过程', '判定依据', '记录'],
    materials: '检测实拍、标准与真实记录',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [20, 35],
    defaultCtaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.ORDER_DELIVERY,
    label: '一张订单如何交付',
    purpose: '展示从需求到发货的交付流程',
    directions: [C],
    quick: false,
    structure: ['需求', '生产', '检验', '包装', '发货'],
    materials: '可公开的真实流程素材',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [25, 45],
    defaultCtaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.PACKING_SHIPPING,
    label: '包装与装柜现场',
    purpose: '展示包装防护、标签与装柜发货',
    directions: [C],
    quick: false,
    structure: ['防护', '标签与清单', '装箱', '发货'],
    materials: '包装和出货实拍',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [15, 30],
    defaultCtaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.CUSTOMIZATION_CASE,
    label: '定制项目如何推进',
    purpose: '用真实定制案例说明合作流程',
    directions: [C],
    quick: false,
    structure: ['客户需求', '方案与样品', '调整确认', '交付'],
    materials: '获准使用的真实定制案例',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [25, 45],
    defaultCtaId: VideoInquiryCtaId.CUSTOMIZATION_INQUIRY,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.ENGINEER_FAQ,
    label: '工程师回答一个问题',
    purpose: '由授权的工程师回答一个采购常见技术问题',
    directions: [C],
    quick: false,
    structure: ['问题', '回答', '实物或资料支持', '建议'],
    materials: '授权口播或审核过的技术回答',
    defaultFormat: VideoPrimaryFormat.TALKING_HEAD,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [20, 40],
    defaultCtaId: VideoInquiryCtaId.APPLICATION_SELECTION,
    requiresLiveEvidence: true,
  },
  {
    id: VideoTradePresetId.CUSTOMER_CASE,
    label: '一个真实合作案例',
    purpose: '展示授权客户案例与可证实的结果',
    directions: [C],
    quick: false,
    structure: ['应用需求', '方案', '交付', '可证实的结果'],
    materials: '授权案例及结果依据',
    defaultFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    defaultVisualStyle: DOCUMENTARY,
    durationRange: [25, 45],
    defaultCtaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    requiresLiveEvidence: true,
  },
]

export interface VideoTradeOptionLabel<T extends string> {
  id: T
  label: string
  /** 写进脚本提示词，说明该选项如何影响脚本与分镜 */
  hint: string
}

export const VIDEO_PRIMARY_FORMATS: readonly VideoTradeOptionLabel<VideoPrimaryFormat>[] = [
  {
    id: VideoPrimaryFormat.TALKING_HEAD,
    label: '口播讲解',
    hint: '人物出镜介绍，台词为主，穿插产品画面',
  },
  {
    id: VideoPrimaryFormat.EXPERIENCE_SHARE,
    label: '体验分享',
    hint: '创作者式使用展示，按问题、体验过程、结果组织',
  },
  {
    id: VideoPrimaryFormat.PRODUCT_SHOWCASE,
    label: '产品展示',
    hint: '突出外观材质与细节，按全貌、局部、特点、定格组织',
  },
  {
    id: VideoPrimaryFormat.SCENARIO_DEMO,
    label: '场景演示',
    hint: '展示具体环境中的用途，按使用前提、操作、结果组织',
  },
  {
    id: VideoPrimaryFormat.STORY_SHORT,
    label: '剧情短片',
    hint: '用人物与故事带出产品，按目标、冲突、反应、变化组织',
  },
  {
    id: VideoPrimaryFormat.PRINCIPLE_EXPLAINER,
    label: '原理讲解',
    hint: '解释结构与工作过程，按部件关系、运动、结果组织',
  },
  {
    id: VideoPrimaryFormat.TUTORIAL_STEPS,
    label: '教程步骤',
    hint: '安装、操作或维护，按条件、步骤、注意事项组织',
  },
  {
    id: VideoPrimaryFormat.BRAND_DOCUMENTARY,
    label: '品牌纪实',
    hint: '工厂、团队与制造过程，以事实素材、过程与旁白组织',
  },
]

export const VIDEO_PACES: readonly VideoTradeOptionLabel<VideoPace>[] = [
  { id: VideoPace.SLOW, label: '舒缓', hint: '镜头较长、切换少、台词稀疏' },
  { id: VideoPace.MODERATE, label: '适中', hint: '镜头时长与台词密度适中' },
  { id: VideoPace.FAST, label: '明快', hint: '镜头短、切换快、台词紧凑' },
]

export const VIDEO_TONES: readonly VideoTradeOptionLabel<VideoTone>[] = [
  { id: VideoTone.PROFESSIONAL, label: '专业可信', hint: '措辞准确克制，用事实与依据说话' },
  { id: VideoTone.FRIENDLY, label: '亲切自然', hint: '口语化、平易近人' },
  { id: VideoTone.HUMOROUS, label: '轻松幽默', hint: '轻松有趣但不夸大事实' },
  { id: VideoTone.WARM, label: '温暖感性', hint: '强调人与合作的温度' },
  { id: VideoTone.SUSPENSE, label: '悬念紧张', hint: '先抛问题或悬念，再揭示答案' },
]

export const VIDEO_CAMERA_MOTIONS: readonly VideoTradeOptionLabel<VideoCameraMotion>[] = [
  { id: VideoCameraMotion.STABLE, label: '稳定', hint: '以固定机位为主，少量缓慢推拉' },
  { id: VideoCameraMotion.MODERATE, label: '适度', hint: '固定机位与平稳推拉、摇移结合' },
  { id: VideoCameraMotion.ACTIVE, label: '活跃', hint: '较多跟拍、环绕与快速推拉' },
]

export interface VideoInquiryCta {
  id: VideoInquiryCtaId
  label: string
  en: string
  zh: string
}

export const VIDEO_INQUIRY_CTAS: readonly VideoInquiryCta[] = [
  {
    id: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    label: '索取规格',
    en: 'Ask us for the specification sheet.',
    zh: '联系我们索取规格表。',
  },
  {
    id: VideoInquiryCtaId.APPLICATION_SELECTION,
    label: '应用选型',
    en: 'Tell us your application—we’ll help you compare options.',
    zh: '告诉我们你的应用需求，我们帮你比较方案。',
  },
  {
    id: VideoInquiryCtaId.CUSTOMIZATION_INQUIRY,
    label: '定制咨询',
    en: 'Which specifications or packaging do you need?',
    zh: '你需要哪些规格或包装？',
  },
  {
    id: VideoInquiryCtaId.REQUEST_CATALOG,
    label: '索取目录',
    en: 'Contact us for the product catalog.',
    zh: '联系我们索取产品目录。',
  },
  {
    id: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    label: '项目采购',
    en: 'Share your project requirements with our team.',
    zh: '将你的项目需求发给我们的团队。',
  },
]

export const VIDEO_CONTENT_DIRECTIONS: readonly { id: VideoContentDirection; label: string }[] = [
  { id: VideoContentDirection.PRODUCT, label: '产品展示' },
  { id: VideoContentDirection.COMPANY, label: '公司实力' },
]

export function findVideoTradePreset(id: string): VideoTradePreset | undefined {
  return VIDEO_TRADE_PRESETS.find(preset => preset.id === id)
}

export function findVideoInquiryCta(id: string): VideoInquiryCta | undefined {
  return VIDEO_INQUIRY_CTAS.find(cta => cta.id === id)
}

/** 按 id 查找呈现形式、节奏、语气或运镜强度的中文名与说明 */
export function findVideoTradeOption<T extends string>(
  options: readonly VideoTradeOptionLabel<T>[],
  id: string,
): VideoTradeOptionLabel<T> | undefined {
  return options.find(option => option.id === id)
}
