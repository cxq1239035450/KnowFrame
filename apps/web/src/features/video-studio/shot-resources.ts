/**
 * @file 分镜图片资源索引
 * @description 同一任务中同名资源共用一张参考图。按实际命中分配到每个镜头，名称暂未使用时保留一份，方便继续插入。草稿中不保存图片链接或文件内容。
 */
import {
  findVideoResourceMentions,
  videoResourceCatalog,
  syncShotResources,
  VIDEO_MAX_SHOT_VISUAL,
  VideoResourceKind,
  VideoContinuation,
  type VideoReferenceImage,
  type VideoShotResource,
} from '@knowframe/shared'
import type { ShotDraft } from './shots'

export const RESOURCE_LABELS: Record<VideoResourceKind, string> = {
  person: '人物',
  prop: '道具',
  scene: '场景',
}

function renameResourceInShots(
  shots: ShotDraft[],
  catalog: VideoShotResource[],
  oldName: string,
  newName: string,
): ShotDraft[] | undefined {
  const result: ShotDraft[] = []
  for (const shot of shots) {
    let offset = 0,
      visual = ''
    for (const { from, to, resource } of findVideoResourceMentions(shot.visual, catalog)) {
      if (resource.name !== oldName) continue
      visual += shot.visual.slice(offset, from) + newName
      offset = to
    }
    visual += shot.visual.slice(offset)
    if (visual.length > VIDEO_MAX_SHOT_VISUAL) return
    result.push({ ...shot, visual })
  }
  return result
}

export function saveResourceBinding(
  shots: ShotDraft[],
  index: number,
  resource: VideoShotResource,
  previousName?: string,
  insertAt?: number,
): ShotDraft[] | undefined {
  const catalog = videoResourceCatalog(shots)
  const current = shots[index]
  if (!current) return
  let next = shots
  if (previousName && resource.name !== previousName) {
    const renamed = renameResourceInShots(shots, catalog, previousName, resource.name)
    if (!renamed) return
    next = renamed
  } else if (!previousName && !current.visual.includes(resource.name)) {
    // 编辑名称时保留用户原来选中的文字，新增名称只在光标处插入。
    const at = insertAt ?? current.visual.length
    const visual = current.visual.slice(0, at) + resource.name + current.visual.slice(at)
    if (visual.length > VIDEO_MAX_SHOT_VISUAL) return
    next = shots.map((shot, i) => (i === index ? { ...shot, visual } : shot))
  }
  const items = previousName
    ? catalog.map(item => (item.name === previousName ? resource : item))
    : [...catalog, resource]
  return syncShotResources(next, items)
}

export function resourceIssue(
  shots: ShotDraft[],
  images: readonly VideoReferenceImage[],
): string | undefined {
  const ids = new Set(images.map(image => image.id))
  for (const [i, shot] of shots.entries()) {
    if (
      shot.entryGuide &&
      shot.entryGuide !== VideoContinuation.TAIL &&
      shot.entryGuide !== VideoContinuation.CONTEXT &&
      !ids.has(shot.entryGuide)
    )
      return '镜头 ' + (i + 1) + ' 的关键帧已移除，请在片段衔接中重新选择。'
    const missing = shot.resources?.find(item => !ids.has(item.imageId))
    if (missing)
      return `镜头 ${i + 1} 的「${missing.name}」缺少参考图，请在大屏编辑中重新关联文件或解除关联。`
  }
}
