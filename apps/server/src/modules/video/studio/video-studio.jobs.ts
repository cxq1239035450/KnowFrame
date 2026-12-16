/**
 * @file 视频工作室队列任务
 * @description 定义脚本、定向优化、镜头生成与剪辑合成的入队参数。每个步骤通过轮次和预期状态隔离，镜头任务携带用户确认的可新提交范围，以及用户是否确认跳过生成前审核。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'
import type { JobState } from 'bullmq'
import {
  type RenderVideoRequest,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoRevisionRequest,
} from '@knowframe/shared'

export const STUDIO_STEP = { SCRIPT: 'script', RENDER: 'render', COMPOSE: 'compose' } as const
export const RENDER_OPERATION = { CLIPS: 'clips', COMPOSE: 'compose' } as const
export type RenderOperation = (typeof RENDER_OPERATION)[keyof typeof RENDER_OPERATION]
export type StudioStep = (typeof STUDIO_STEP)[keyof typeof STUDIO_STEP]

export interface StudioScriptJobData extends WorkspaceJobData {
  generationId: string
  /** 提交时的 attempt；与生成任务当前 attempt 不一致的任务已过期，直接跳过 */
  attempt: number
  revisionNote?: string
  /** 与整稿重写互斥。定向修改按批生成，统一保存，不触发自动修订或重画设定图。 */
  revision?: VideoRevisionRequest
}

/** 已保存的脚本通过任务定位，允许新提交的镜头范围只对本轮生效。 */
export interface StudioRenderJobData
  extends
    WorkspaceJobData,
    Pick<RenderVideoRequest, 'approvedNewShotIndices' | 'parallelism' | 'autoEdit' | 'skipReview'> {
  /** 旧队列任务无此字段，沿用一键生成并合成。 */
  operation?: RenderOperation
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
  [STUDIO_STEP.COMPOSE]: VideoGenerationStatus.COMPOSING,
}

/** 每一步失败时记录的失败阶段 */
export const STEP_FAILED_STAGE: Record<StudioStep, VideoGenerationStage> = {
  [STUDIO_STEP.SCRIPT]: VideoGenerationStage.SCRIPT,
  [STUDIO_STEP.RENDER]: VideoGenerationStage.VIDEO,
  [STUDIO_STEP.COMPOSE]: VideoGenerationStage.COMPOSE,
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
  if (status === VideoGenerationStatus.COMPOSING) return STUDIO_STEP.COMPOSE
  if (status === VideoGenerationStatus.RENDERING) return STUDIO_STEP.RENDER
  return undefined
}

export function toErrorMessage(error: unknown, prefix = ''): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `${prefix}${raw || 'unknown error'}`.slice(0, MAX_ERROR_LENGTH)
}
