/**
 * @file 分镜资源匹配与跨镜头同步
 * @description 以 UTF-16 字符偏移返回正文中不重叠的完整名称，前端编辑器高亮与服务端配图使用相同规则。按正文同步各镜头的资源，未引用的名称保留一份，供后续插入。
 */
import type { VideoShotResource } from './schemas/video-reference.schema'

export interface VideoResourceMention {
  from: number
  to: number
  resource: VideoShotResource
}

export function findVideoResourceMentions(
  text: string,
  resources: readonly VideoShotResource[],
): VideoResourceMention[] {
  const ordered = resources
    .filter(item => item.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length)
  if (!ordered.length) return []
  const matches: VideoResourceMention[] = []
  for (let from = 0; from < text.length;) {
    const resource = ordered.find(item => text.startsWith(item.name, from))
    if (!resource) {
      from++
      continue
    }
    const to = from + resource.name.length
    matches.push({ from, to, resource })
    from = to
  }
  return matches
}

interface ResourceShot {
  visual: string
  resources?: VideoShotResource[]
}

export function videoResourceCatalog(shots: readonly ResourceShot[]): VideoShotResource[] {
  const byName = new Map<string, VideoShotResource>()
  for (const shot of shots) {
    for (const item of shot.resources ?? []) if (!byName.has(item.name)) byName.set(item.name, item)
  }
  return [...byName.values()]
}

export function sameShotResources(
  a: readonly VideoShotResource[] = [],
  b: readonly VideoShotResource[] = [],
): boolean {
  return (
    a.length === b.length &&
    a.every(item =>
      b.some(
        other =>
          item.imageId === other.imageId &&
          item.kind === other.kind &&
          item.name === other.name &&
          item.fileName === other.fileName,
      ),
    )
  )
}

export function syncShotResources<T extends ResourceShot>(
  shots: readonly T[],
  catalog = videoResourceCatalog(shots),
): T[] {
  const linked = shots.map(() => new Set<VideoShotResource>())
  const used = new Set<string>()
  for (const [index, shot] of shots.entries()) {
    for (const { resource } of findVideoResourceMentions(shot.visual, catalog)) {
      linked[index]?.add(resource)
      used.add(resource.name)
    }
  }
  for (const item of catalog) {
    if (used.has(item.name)) continue
    const owner = shots.findIndex(shot => shot.resources?.some(old => old.name === item.name))
    linked[Math.max(owner, 0)]?.add(item)
  }
  return shots.map((shot, i) => {
    const next = catalog.filter(item => linked[i]?.has(item))
    if (sameShotResources(shot.resources, next)) return shot
    const updated = { ...shot }
    if (next.length) updated.resources = next
    else delete updated.resources
    return updated
  })
}
