/**
 * @file Agent 能力接口
 * @description 定义短视频脚本编写、Remotion 画面代码编写、情报采集、爆款内容采集、分版位用户画像推断、爆款规律总结、视频分析、入库评估、首页助手问答、企业画像生成、产品三视图设定图生成、角色设定图生成、素材拓展（按分镜建议画面参考图并生成图片）等 Agent 能力的接口与注入 token；业务模块只依赖此接口，具体实现（mock、Mastra 等）由 AgentModule 按配置注入，每项能力可使用不同的执行引擎。
 */
import type { IntelSourceType, KnowledgeAssessmentRecommendation } from '@knowframe/shared'
import type { EngineInfo, ImageAsset } from '../integration.types'

export const AGENT_PORT = Symbol('AGENT_PORT')

export interface DraftVideoScriptInput {
  /** 仅用于本地归因，适配器不得发送至外部服务。 */
  trace?: {
    subjectId: string
    revision?: number
    references?: Array<{ entryId: string; version: number }>
    parentKey?: string
  }
  /** 展开单章时使用相对时间轴。 */
  chapterDurationSec?: number
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  prompt: string
  /** 返回结果必须符合的 JSON Schema */
  outputSchema: Record<string, unknown>
  /** 参考图片，Agent 需要查看它再写脚本 */
  image?: ImageAsset
  timeoutMs: number
}

export interface DraftVideoScriptResult {
  /** Agent 返回的结构化草稿，未经业务规范化，由调用方校验 */
  draft: Record<string, unknown>
  engine: string
  durationMs: number
}

export interface AuthorVideoCompositionInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行 */
  idempotencyKey: string
  prompt: string
  /** Agent 的工作目录（Remotion 项目根目录） */
  workspaceDir: string
  /** Agent 必须写出的主组件文件（绝对路径，位于 workspaceDir 内） */
  targetFile: string
  timeoutMs: number
}

/** Agent 能力，每项能力可配置不同的执行引擎 */
export const AgentCapability = {
  VIDEO_SCRIPT: 'video-script',
  VIDEO_COMPOSITION: 'video-composition',
  INTEL_COLLECT: 'intel-collect',
  VIDEO_ANALYSIS: 'video-analysis',
  KNOWLEDGE_ASSESS: 'knowledge-assess',
  /** 联网搜索各社媒版位的爆款内容 */
  INTEL_SOCIAL: 'intel-social',
  /** 根据某个版位爆款内容的评论与互动推断用户画像 */
  AUDIENCE_PERSONA: 'audience-persona',
  /** 总结一个采集批次爆款内容的共性规律 */
  INTEL_SOCIAL_SUMMARY: 'intel-social-summary',
  /** 首页助手：依据看板数据与知识库回答用户问题 */
  ASSISTANT_CHAT: 'assistant-chat',
  /** 阅读企业官网生成企业画像 */
  ENTERPRISE_PROFILE: 'enterprise-profile',
  /** 生成产品三视图设定图（一张图内画出正、侧、背面） */
  PRODUCT_VIEWS: 'product-views',
  /** 把同一企业近期生成前审核的问题归纳为写稿经验 */
  REVIEW_LESSONS: 'review-lessons',
} as const
export type AgentCapability = (typeof AgentCapability)[keyof typeof AgentCapability]

export interface CollectIntelInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  /** 采集要求（关键词、来源类型、筛选标准），由情报模块组织；返回格式由适配器约束 */
  prompt: string
  /** 最多返回的资料数，超出部分由适配器截断 */
  maxItems: number
  timeoutMs: number
}

/** Agent 采集到的一篇资料 */
export interface CollectedIntelDocument {
  url: string
  sourceName: string
  title: string
  /** 正文（纯文本或 Markdown），由情报管线清洗 */
  content: string
  sourceType: IntelSourceType
  /** ISO 8601，未知时为 null */
  publishedAt: string | null
}

export interface CollectIntelResult {
  documents: CollectedIntelDocument[]
  engine: string
  durationMs: number
}

export interface AnalyzeVideoInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  prompt: string
  /** 返回结果必须符合的 JSON Schema */
  outputSchema: Record<string, unknown>
  /** 按时间顺序抽取的关键帧，提示词中说明各帧对应的时间点 */
  frames: ImageAsset[]
  timeoutMs: number
}

/** 联网执行、返回结构化结果的 Agent 任务；提示词与 JSON Schema 由业务模块组织，结果由业务模块校验 */
export interface StructuredTaskInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  prompt: string
  /** 返回结果必须符合的 JSON Schema（需满足 codex 的严格结构化输出规则） */
  outputSchema: Record<string, unknown>
  timeoutMs: number
  /**
   * 边做边交：Agent 每确认一条结果（结构同结果列表中的单个元素）就交给调用方，运行中断时已交出的条目不丢失。
   * 同一条可能在重试或最终结果中再次出现，调用方需幂等处理；不支持的适配器不调用，只返回最终结果。
   */
  onPartialItems?: (items: Record<string, unknown>[]) => Promise<void>
}

export interface StructuredOutputResult {
  /** Agent 返回的结构化结果，未经业务校验，由调用方校验 */
  output: Record<string, unknown>
  engine: string
  durationMs: number
}

export interface AssessKnowledgeInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  /** 待入库的内容、来源与 bot 评分表，由知识库模块组织；返回格式由适配器约束 */
  prompt: string
  timeoutMs: number
}

export interface AssessKnowledgeResult {
  recommendation: KnowledgeAssessmentRecommendation
  /** 入库价值，0–100 */
  score: number
  reasons: string[]
  suggestedTitle: string | null
  engine: string
  durationMs: number
}

export interface GenerateProductViewsInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  /** 产品文字说明（用户文案与 Agent 对参考图片的描述） */
  productDescription: string
  /** 用户上传的产品参考图片 */
  productImage?: ImageAsset
  /** 当前选用的设定图；有修改意见时表示在这张图的基础上调整 */
  previousSheet?: ImageAsset
  /** 人工给出的修改意见 */
  note?: string
  timeoutMs: number
}

export interface GenerateProductViewsResult {
  /** 三视图设定图：同一张横向画布上从左到右画出正面、侧面、背面 */
  image: ImageAsset
  engine: string
  durationMs: number
}

export interface GenerateCharacterSheetInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  /** 角色名称与外观、服装、性格说明 */
  characterDescription: string
  /** 角色已有的图片（照片、单视角图或补充图），用于保持外观一致 */
  referenceImages: ImageAsset[]
  /** 当前已确认的设定图；有修改意见时表示在这张图的基础上调整 */
  previousSheet?: ImageAsset
  /** 人工给出的修改意见 */
  note?: string
  timeoutMs: number
}

export interface GenerateCharacterSheetResult {
  /** 角色设定图：同一张横向画布上从左到右画出同一角色的正面、侧面、背面全身像 */
  image: ImageAsset
  engine: string
  durationMs: number
}

/** 交给 Agent 分析素材需求的一段分镜 */
export interface MaterialNeedShot {
  /** 镜头序号，从 0 开始 */
  index: number
  visual: string
  caption: string
  /** 已绑定的分镜资源名称 */
  resourceNames: string[]
  /** 标注为需实拍：不能为它建议 AI 图 */
  liveFootage: boolean
  /** 含[待补充：…]占位：缺的是事实，AI 图不能补 */
  missingFacts: boolean
}

export interface ProposeMaterialNeedsInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  /** 产品说明（标题、用户文案与 Agent 对参考图片的描述） */
  productDescription: string
  /** 外贸预设建议准备的素材说明；没有预设时为空 */
  presetMaterials?: string
  shots: MaterialNeedShot[]
  /** 任务中已有的参考图名称，建议的名称不能与之重复 */
  existingReferenceNames: string[]
  /** 最多建议的条数 */
  maxItems: number
  /** 用户补充说明 */
  note?: string
  timeoutMs: number
}

/** Agent 建议的一项素材需求，已按长度与格式校验，业务规则（镜头范围、实拍标记）由调用方再次校验 */
export interface ProposedMaterialNeed {
  shotIndexes: number[]
  purpose: string
  prompt: string
  name: string
}

export interface ProposeMaterialNeedsResult {
  items: ProposedMaterialNeed[]
  engine: string
  durationMs: number
}

export interface GenerateMaterialImageInput {
  /** 幂等键：相同键的重复调用复用同一次 Agent 运行的结果 */
  idempotencyKey: string
  prompt: string
  /** 生成任务的画幅，如 9:16 */
  aspectRatio: string
  /** 保持产品外观一致的参考图（已确认的三视图设定图、用户产品照片） */
  references: { label: string; kind: 'product' | 'sheet'; image: ImageAsset }[]
  /** 继续优化：在这张图（当前采用的版本）上按修改说明调整，其余保持不变；首次生成时不传 */
  refine?: { baseImage: ImageAsset; instruction: string }
  timeoutMs: number
}

export interface GenerateMaterialImageResult {
  image: ImageAsset
  engine: string
  durationMs: number
}

export interface AgentPort {
  /** 当前使用的 Agent 服务 */
  readonly engine: EngineInfo
  /** 某项能力实际使用的执行引擎 */
  engineOf(capability: AgentCapability): EngineInfo
  /** 根据提示词（和参考图片）编写短视频脚本，返回符合 outputSchema 的结构化结果 */
  draftVideoScript(input: DraftVideoScriptInput): Promise<DraftVideoScriptResult>
  /** 在 Remotion 项目中编写画面代码，完成后 targetFile 必须存在 */
  authorVideoComposition(input: AuthorVideoCompositionInput): Promise<void>
  /** 按要求上网搜索并抓取资料，返回带来源的文档 */
  collectIntel(input: CollectIntelInput): Promise<CollectIntelResult>
  /** 查看关键帧与视频信息，返回符合 outputSchema 的分析结果 */
  analyzeVideo(input: AnalyzeVideoInput): Promise<StructuredOutputResult>
  /** 评估一条内容是否值得写入知识库 */
  assessKnowledgeCandidate(input: AssessKnowledgeInput): Promise<AssessKnowledgeResult>
  /** 联网搜索行业关键词与 Hashtag 在各版位的爆款内容，返回符合 outputSchema 的结果 */
  collectSocialVideos(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 根据给定版位的爆款内容（可打开链接查看更多评论）推断用户画像，返回符合 outputSchema 的结果 */
  inferAudiencePersona(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 根据一个采集批次的爆款内容总结选题、钩子、文案与发布规律，返回符合 outputSchema 的结果 */
  summarizeSocialTrends(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 首页助手多步工具循环中的一步：依据提示词中的业务上下文与之前步骤的工具结果，给出回答或要调用的工具（自身只读，不联网、不改文件；工具由后端执行），返回符合 outputSchema 的结果 */
  answerAssistant(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 联网阅读企业官网（产品、应用、案例等页面），返回符合 outputSchema 的企业画像 */
  profileEnterprise(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 只依据提示词中的审核问题（不联网、不改文件）归纳可复用的写稿经验，返回符合 outputSchema 的结果 */
  summarizeReviewLessons(input: StructuredTaskInput): Promise<StructuredOutputResult>
  /** 依据产品图片与说明生成一张白底三视图设定图（正面、侧面、背面画在同一张图上） */
  generateProductViews(input: GenerateProductViewsInput): Promise<GenerateProductViewsResult>
  /** 依据角色说明与已有图片生成一张白底角色设定图（正面、侧面、背面全身像画在同一张图上），与三视图使用同一执行引擎 */
  generateCharacterSheet(input: GenerateCharacterSheetInput): Promise<GenerateCharacterSheetResult>
  /** 依据分镜与产品说明建议需要补充的画面参考图（不为需实拍分镜建议，不用 AI 图补充事实），与写脚本使用同一执行引擎 */
  proposeMaterialNeeds(input: ProposeMaterialNeedsInput): Promise<ProposeMaterialNeedsResult>
  /** 按提示词生成一张画面参考图（带 refine 时在给定的图上按修改说明调整），与三视图使用同一执行引擎 */
  generateMaterialImage(input: GenerateMaterialImageInput): Promise<GenerateMaterialImageResult>
}
