/**
 * @file 队列与任务名称
 * @description 集中定义 BullMQ 队列名和任务名，避免魔法字符串。
 */

export const QueueName = {
  INTEL: 'intel',
  KNOWLEDGE: 'knowledge',
  /** 视频工作室：脚本生成与渲染，耗时长，单并发执行 */
  VIDEO_STUDIO: 'video-studio',
  /** 外部镜头生成（含自动剪辑），不阻塞脚本编写 */
  VIDEO_CLIPS: 'video-clips',
  /** 用户提交的剪辑合成：本机 FFmpeg，不排在长时间的镜头生成之后 */
  VIDEO_COMPOSE: 'video-compose',
  /** 视频分析：Agent 分析参考/竞品视频与 bot 校验 */
  VIDEO_ANALYSIS: 'video-analysis',
  /** 视频脚本与视频分析的 bot 校验：调用外部 bot，不占用本机渲染与抽帧资源 */
  VIDEO_REVIEW: 'video-review',
  /** 成片发布到社媒平台 */
  VIDEO_PUBLISH: 'video-publish',
  /** 产品三视图：本机 Agent 生图耗时长，单并发执行 */
  VIDEO_PRODUCT_VIEWS: 'video-product-views',
  /** 素材拓展：Agent 按脚本分析需要的画面参考图 */
  VIDEO_MATERIAL_PROPOSALS: 'video-material-proposals',
  /** 素材拓展：本机 Agent 逐张生成画面参考图与继续优化的新版本，耗时长，单并发执行 */
  VIDEO_MATERIAL_IMAGES: 'video-material-images',
  /** 首页助手：Agent 回答对话消息 */
  ASSISTANT: 'assistant',
  /** 企业画像：Agent 阅读企业官网生成画像 */
  ENTERPRISE: 'enterprise',
  /** 角色卡：本机 Agent 生成角色设定图，耗时长，单并发执行 */
  CHARACTER_SHEETS: 'character-sheets',
} as const
export type QueueName = (typeof QueueName)[keyof typeof QueueName]

export const JobName = {
  INTEL_COLLECT: 'collect',
  /** bot 校验采集批次并提交入库审批 */
  INTEL_REVIEW: 'intel-review',
  /** Agent 推断一个用户画像版本并提交入库审批 */
  INTEL_PERSONA: 'intel-persona',
  /** Agent 总结爆款内容批次的爆款规律并提交入库审批 */
  INTEL_SUMMARY: 'intel-summary',
  /** 定时采集检查：每分钟一次，为到期的执行时刻创建热点资讯与爆款内容采集批次 */
  INTEL_SCHEDULE: 'intel-schedule',
  /** Agent 评估入库候选 */
  KNOWLEDGE_ASSESS: 'candidate-assess',
  WIKI_PUBLISH: 'wiki-publish',
  STUDIO_SCRIPT: 'studio-script',
  STUDIO_RENDER: 'studio-render',
  /** Agent 生成产品三视图 */
  PRODUCT_VIEWS_GENERATE: 'product-views-generate',
  /** Agent 按脚本分析素材拓展需求 */
  MATERIAL_NEEDS_PROPOSE: 'material-needs-propose',
  /** Agent 为一项素材拓展需求生成图片 */
  MATERIAL_IMAGE_GENERATE: 'material-image-generate',
  /** Agent 在当前采用的素材图上按修改说明生成一个新版本 */
  MATERIAL_IMAGE_REFINE: 'material-image-refine',
  /** bot 校验视频脚本 */
  STUDIO_SCRIPT_REVIEW: 'studio-script-review',
  /** Agent 把近期生成前审核问题归纳为写稿经验并提交入库审批 */
  REVIEW_LESSONS_SUMMARIZE: 'review-lessons-summarize',
  ANALYSIS_RUN: 'analysis-run',
  /** bot 校验视频分析并提交入库审批 */
  ANALYSIS_REVIEW: 'analysis-review',
  /** 把成片发布到一个投放位置 */
  PUBLICATION_PUBLISH: 'publication-publish',
  /** Agent 回答一条对话消息 */
  ASSISTANT_REPLY: 'assistant-reply',
  /** Agent 阅读企业官网生成企业画像 */
  ENTERPRISE_PROFILE: 'enterprise-profile',
  /** Agent 生成角色设定图 */
  CHARACTER_SHEET_GENERATE: 'character-sheet-generate',
} as const
export type JobName = (typeof JobName)[keyof typeof JobName]
