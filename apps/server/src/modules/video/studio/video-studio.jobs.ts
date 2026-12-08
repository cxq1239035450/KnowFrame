/**
 * @file 视频工作室队列任务
 * @description 定义 video-studio 队列中脚本与渲染任务的数据结构、确定性 jobId、"执行中"所对应的 BullMQ 任务状态，以及记录到生成任务上的错误信息格式。
 */
import type { JobState } from 'bullmq'
import { VideoGenerationStage, VideoGenerationStatus } from '@knowframe/shared'

export const STUDIO_STEP = { SCRIPT: 'script', RENDER: 'render' } as const
export type StudioStep = (typeof STUDIO_STEP)[keyof typeof STUDIO_STEP]

export interface StudioScriptJobData {
  generationId: string
  /** 提交时的 attempt；与生成任务当前 attempt 不一致的任务已过期，直接跳过 */
  attempt: number
  revisionNote?: string
}

/** 脚本修改在提交渲染时已保存到生成任务上，任务只携带定位信息 */
export interface StudioRenderJobData {
  generationId: string
  attempt: number
}

export type StudioJobData = StudioScriptJobData | StudioRenderJobData

export interface StudioJobResult {
  generationId: string
  skipped: boolean
  renderId?: string
}

/** 每一步执行中时生成任务所处的状态 */
export const STEP_RUNNING_STATUS: Record<StudioStep, VideoGenerationStatus> = {
  [STUDIO_STEP.SCRIPT]: VideoGenerationStatus.SCRIPTING,
  [STUDIO_STEP.RENDER]: VideoGenerationStatus.RENDERING,
}

/** 每一步失败时记录的失败阶段 */
export const STEP_FAILED_STAGE: Record<StudioStep, VideoGenerationStage> = {
  [STUDIO_STEP.SCRIPT]: VideoGenerationStage.SCRIPT,
  [STUDIO_STEP.RENDER]: VideoGenerationStage.VIDEO,
}

/** 队列任务处于这些状态时，生成任务视为仍在执行中 */
export const LIVE_JOB_STATES: ReadonlySet<JobState | 'unknown'> = new Set<JobState | 'unknown'>([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
])

const MAX_ERROR_LENGTH = 1000

export function studioJobId(generationId: string, step: StudioStep, attempt: number): string {
  return `${generationId}-${step}-${attempt}`
}

/** 状态为执行中时对应的步骤；其他状态返回 undefined */
export function runningStepOf(status: VideoGenerationStatus): StudioStep | undefined {
  if (status === VideoGenerationStatus.SCRIPTING) return STUDIO_STEP.SCRIPT
  if (status === VideoGenerationStatus.RENDERING) return STUDIO_STEP.RENDER
  return undefined
}

export function toErrorMessage(error: unknown, prefix = ''): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `${prefix}${raw || 'unknown error'}`.slice(0, MAX_ERROR_LENGTH)
}
