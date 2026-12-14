/**
 * @file 素材拓展任务与纯函数
 * @description 定义素材需求分析、素材图生成与继续优化的任务数据、确定性 jobId、由需求与生成次数推导的参考图 id、由需求与版本号推导的版本 id 与版本图片存储 key，以及纯函数：校验需求的目标镜头（必须存在且不能是需实拍分镜）、为生成的参考图选取不冲突的资源名称、把参考图绑定到目标镜头（在正文末尾补上名称引用，已绑定的跳过，镜头已变化或需实拍时跳过并说明原因）。
 */
import { createHash } from 'crypto'
import {
  findVideoResourceMentions,
  isLiveFootageShot,
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_REFERENCE_NAME,
  VIDEO_MAX_SHOT_VISUAL,
  type VideoShot,
  type VideoShotResource,
} from '@knowframe/shared'
import type { WorkspaceJobData } from '@common/workspace/workspace-job'

export interface MaterialProposalJobData extends WorkspaceJobData {
  generationId: string
  /** 提交时的分析版本号；与生成任务当前版本号不一致的任务已过期 */
  round: number
  note?: string
}

export interface MaterialImageJobData extends WorkspaceJobData {
  generationId: string
  needId: string
  /** 提交时的生成次数；与需求当前次数不一致的任务已过期 */
  attempt: number
}

export interface MaterialRefineJobData extends WorkspaceJobData {
  generationId: string
  needId: string
  /** 要生成的版本号；对应版本已不在排队或生成中的任务已过期 */
  version: number
}

/** 需要立即标记失败、不再重试的错误（如任务执行中、参考图已满） */
export class MaterialJobError extends Error {
  override readonly name = 'MaterialJobError'
}

export function materialProposalJobId(generationId: string, round: number): string {
  return `${generationId}-materials-propose-${round}`
}

export function materialImageJobId(needId: string, attempt: number): string {
  return `${needId}-image-${attempt}`
}

export function materialRefineJobId(needId: string, version: number): string {
  return `${needId}-refine-${version}`
}

function seededUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex')
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** 由需求 id 与生成次数推导的 UUID，队列重试时得到同一张参考图，不会重复加入 */
export function materialImageId(needId: string, attempt: number): string {
  return seededUuid(`${needId}-image-${attempt}`)
}

/** 由需求 id 与版本号推导的版本 id；版本号只增不减，同一需求内不会重复 */
export function materialVersionId(needId: string, version: number): string {
  return seededUuid(`${needId}-version-${version}`)
}

/** 继续优化生成的版本图片单独存放，不占参考图名额；v1 直接使用参考图首次写入的文件 */
export function materialVersionStorageKey(
  generationId: string,
  needId: string,
  version: number,
  ext: string,
): string {
  return `video-studio/materials/${generationId}/${needId}/v${version}.${ext}`
}

/** 目标镜头的问题；没有问题时返回 undefined。镜头序号从 0 开始，提示中按 1 开始显示 */
export function shotIndexesIssue(
  shots: readonly Pick<VideoShot, 'visual'>[],
  indexes: readonly number[],
): string | undefined {
  for (const index of indexes) {
    const shot = shots[index]
    if (!shot) return `镜头 ${index + 1} 不存在，请重新选择目标镜头`
    if (isLiveFootageShot(shot))
      return `镜头 ${index + 1} 标注为需实拍素材，不能使用 AI 图，请改选其他镜头`
  }
  return undefined
}

/** 去掉不存在与需实拍的镜头，保留原顺序 */
export function eligibleShotIndexes(
  shots: readonly Pick<VideoShot, 'visual'>[],
  indexes: readonly number[],
): number[] {
  return [...new Set(indexes)].filter(index => {
    const shot = shots[index]
    return Boolean(shot && !isLiveFootageShot(shot))
  })
}

/**
 * 选取资源名称：不能与已有参考图或分镜资源重名，也不能出现在非目标镜头的正文中，
 * 否则同名匹配会把 AI 图带进其他镜头（包括需实拍的镜头）。
 */
export function materialResourceName(
  base: string,
  taken: ReadonlySet<string>,
  otherVisuals: readonly string[],
): string {
  const free = (name: string): boolean =>
    !taken.has(name) && !otherVisuals.some(visual => visual.includes(name))
  if (free(base)) return base
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '（AI）' : `（AI${n}）`
    const candidate = base.slice(0, VIDEO_MAX_REFERENCE_NAME - suffix.length).trim() + suffix
    if (free(candidate)) return candidate
  }
}

export interface MaterialBinding {
  shots: VideoShot[]
  /** 已绑定（含此前已绑定）的镜头序号 */
  bound: number[]
  /** 未绑定的镜头与原因 */
  skipped: string[]
}

export function bindMaterialToShots(
  shots: readonly VideoShot[],
  indexes: readonly number[],
  resource: VideoShotResource,
): MaterialBinding {
  const next = [...shots]
  const bound: number[] = []
  const skipped: string[] = []
  for (const index of indexes) {
    const shot = next[index]
    const label = `镜头 ${index + 1}`
    if (!shot) {
      skipped.push(`${label}已不存在`)
      continue
    }
    if (isLiveFootageShot(shot)) {
      skipped.push(`${label}已标注为需实拍素材`)
      continue
    }
    const resources = shot.resources ?? []
    if (resources.some(item => item.imageId === resource.imageId)) {
      bound.push(index)
      continue
    }
    if (resources.some(item => item.name === resource.name)) {
      skipped.push(`${label}已有同名资源`)
      continue
    }
    if (resources.length >= VIDEO_MAX_REFERENCE_IMAGES) {
      skipped.push(`${label}的资源已达上限`)
      continue
    }
    const mentioned = findVideoResourceMentions(shot.visual, [resource]).length > 0
    const visual = mentioned ? shot.visual : `${shot.visual}（画面参考：${resource.name}）`
    if (visual.length > VIDEO_MAX_SHOT_VISUAL) {
      skipped.push(`${label}的画面描述已达长度上限`)
      continue
    }
    next[index] = { ...shot, visual, resources: [...resources, resource] }
    bound.push(index)
  }
  return { shots: next, bound, skipped }
}
