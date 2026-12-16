/**
 * @file 分镜图片资源绑定
 * @description 只允许本任务的普通参考图参与绑定。存在分镜资源绑定时各生成段只提取正文引用的图片，避免新增第 7 张参考图触发前序镜头缓存失效；审核和生成共用正文匹配与图片编号规则，不向模型发送文件名或资源 ID。另给出首帧起拍时第 1 段包含的分镜（这些分镜不使用参考图，素材拓展与角色自动绑定据此跳过），以及资源图片失效的分镜供预检逐项列出。
 */
import {
  VIDEO_SEGMENT_REFERENCES,
  findVideoResourceMentions,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoResourceKind,
  VideoContinuation,
  type VideoShot,
  videoClipSegments,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'

export interface ShotImageLayout {
  modelIds?: readonly string[]
  referenceIds?: readonly string[]
  hasFirstFrame: boolean
  /** 本生成段是否附带产品三视图设定图；省略时视为附带 */
  hasSheet?: boolean
  guideMode?: VideoClipGuideMode
  entryGuide?: string
}

const RESOURCE_LABEL: Record<VideoResourceKind, string> = {
  [VideoResourceKind.PERSON]: '人物',
  [VideoResourceKind.SCENE]: '场景',
  [VideoResourceKind.PROP]: '道具',
}

/** 资源图片不在本任务参考图中的分镜下标 */
export function invalidResourceShots(
  shots: readonly VideoShot[],
  referenceIds?: readonly string[],
): number[] {
  return shots.flatMap((shot, index) =>
    shot.resources?.some(item => !referenceIds?.includes(item.imageId)) ? [index] : [],
  )
}

export function invalidResourceMessage(index: number): string {
  return `镜头 ${index + 1} 的资源图片不在本任务的参考图中，请解除绑定或重新选择参考图后再审核。`
}

export function assertShotResources(
  shots: readonly VideoShot[],
  referenceIds?: readonly string[],
): void {
  const [index] = invalidResourceShots(shots, referenceIds)
  if (index !== undefined) throw BusinessException.invalidState(invalidResourceMessage(index))
}

/**
 * 首帧起拍时第 1 段只使用首帧图，不发送三视图与参考图；返回第 1 段包含的分镜下标。
 * 整段生成时全片只有一段，返回全部分镜；参考图引导时返回空数组。
 */
export function firstFrameLockedShots(
  shots: readonly VideoShot[],
  splitMode: VideoClipSplitMode | null | undefined,
  guideMode: VideoClipGuideMode | null | undefined,
): number[] {
  if (guideMode !== VideoClipGuideMode.FIRST_FRAME) return []
  const first = videoClipSegments(shots, splitMode ?? VideoClipSplitMode.PER_SHOT)[0]
  if (!first) return []
  if (first.shotIndex === WHOLE_VIDEO_SHOT_INDEX) return shots.map((_, index) => index)
  const end = first.shotEndIndex ?? first.shotIndex
  return Array.from({ length: end - first.shotIndex + 1 }, (_, i) => first.shotIndex + i)
}

export function hasBoundResources(shots: readonly VideoShot[]): boolean {
  return shots.some(shot => Boolean(shot.resources?.length))
}

/** 绑定了分镜资源的任务始终只提取本段正文使用的图片，避免图数跨过 6 张时改变旧镜头哈希；未绑定分镜资源的任务在 6 张内保留全局配图。 */
export function segmentImages(
  shots: readonly VideoShot[],
  ids?: readonly string[],
  taskHasResources = hasBoundResources(shots),
): readonly string[] | undefined {
  if (!ids) return undefined
  if (!taskHasResources && ids.length <= VIDEO_SEGMENT_REFERENCES) return ids
  const selected = new Set(
    shots.flatMap(shot =>
      findVideoResourceMentions(shot.visual, shot.resources ?? []).map(m => m.resource.imageId),
    ),
  )
  return ids.filter(id => selected.has(id))
}

/** 参考图按上传顺序紧随设定图。同一生成段的所有分镜共享一套配图。 */
export function describeShotResources(
  shot: VideoShot,
  segmentIndex: number,
  layout: ShotImageLayout,
  forReview = false,
): string {
  if (!shot.resources?.length) return ''
  const first = segmentIndex === 0
  const onlyFrame = layout.entryGuide
    ? layout.entryGuide !== VideoContinuation.CONTEXT
    : first && layout.guideMode === VideoClipGuideMode.FIRST_FRAME
  const hasSheet = layout.hasSheet ?? true
  const startNumber = 1 + (first && layout.hasFirstFrame ? 1 : 0) + (hasSheet ? 1 : 0)
  const used = new Set(
    findVideoResourceMentions(shot.visual, shot.resources).map(item => item.resource.name),
  )
  const details = shot.resources.flatMap(({ kind, name, imageId }) => {
    const referenceIndex = layout.referenceIds?.indexOf(imageId) ?? -1
    if (referenceIndex < 0) return []
    const label = `${RESOURCE_LABEL[kind]}「${name}」`
    const sentIndex = layout.modelIds?.indexOf(imageId) ?? referenceIndex
    const modelImage = '图' + (startNumber + sentIndex)
    if (!forReview) return used.has(name) && !onlyFrame ? [`${label}参照${modelImage}`] : []
    const role = !used.has(name)
      ? '正文未引用'
      : onlyFrame
        ? '首帧优先，本段不发送参考图'
        : `模型${modelImage}`
    return [`${label}对应参考图 ${referenceIndex + 1}（${role}）`]
  })
  return details.length ? `分镜资源：${details.join('；')}。` : ''
}
