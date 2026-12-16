/**
 * @file 角色设定图任务与纯函数
 * @description 定义 character-sheets 队列的任务数据、确定性 jobId、仍在执行的任务状态，以及交给 Agent 的角色说明与错误信息截断。生成任务按角色的设定图版本号区分，同一版本重复投递会被去重。
 */
import type { JobState } from 'bullmq'
import type { WorkspaceJobData } from '@common/workspace/workspace-job'

export interface CharacterSheetJobData extends WorkspaceJobData {
  characterId: string
  /** 提交时角色的设定图版本号；与角色当前版本号不一致的任务已过期 */
  round: number
}

export interface CharacterSheetJobResult {
  characterId: string
  skipped: boolean
  /** 本轮生成成功的角色图片 id */
  imageId: string | null
}

/** 本机生图耗时长，失败后重试一次，再失败由用户决定是否重新生成 */
export const CHARACTER_SHEET_ATTEMPTS = 2

const MAX_ERROR_LENGTH = 500

export const LIVE_JOB_STATES: ReadonlySet<JobState | 'unknown'> = new Set<JobState | 'unknown'>([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
])

export function characterSheetJobId(characterId: string, round: number): string {
  return `${characterId}-sheet-${round}`
}

export function errorMessageOf(error: unknown, prefix = ''): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `${prefix}${raw || 'unknown error'}`.slice(0, MAX_ERROR_LENGTH)
}

/** 交给 Agent 的角色说明：只列出已填写的设定 */
export function characterDescriptionOf(character: {
  name: string
  appearance: string
  wardrobe: string
  personality: string
}): string {
  return [
    `角色名称：${character.name}`,
    character.appearance ? `外观：${character.appearance}` : '',
    character.wardrobe ? `服装与配饰：${character.wardrobe}` : '',
    character.personality ? `性格（用于表情与姿态）：${character.personality}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}
