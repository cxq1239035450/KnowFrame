/**
 * @file 视频模块领域事件
 * @description 视频模块对外发布的事件定义：生成任务的脚本“落定”（写完并完成 Bot 校验、不再自动修订，可以渲染）或脚本生成失败时发布，供首页对话在原会话中跟进（追加渲染待确认单或失败说明）；视频分析写入分析结果（analyzed）时发布，供企业画像模块对拆解完成的爆款内容自动评判。事件只在执行脚本、校验与分析的 worker 进程内发布，订阅方需注册在同一进程；订阅方失败不影响视频流程。
 */

export const VideoEvent = {
  SCRIPT_SETTLED: 'video.script.settled',
  ANALYSIS_ANALYZED: 'video.analysis.analyzed',
} as const

export interface VideoScriptSettledEvent {
  generationId: string
  /** 脚本生成失败的原因；为 null 表示脚本已写完且不再自动修订，可以渲染 */
  error: string | null
}

export interface VideoAnalysisAnalyzedEvent {
  analysisId: string
  /** 分析来自爆款内容（自动拆解或从爆款内容发起）时为内容 id，否则为 null */
  socialVideoId: string | null
}
