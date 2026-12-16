/**
 * @file 角色资源绑定
 * @description 纯函数：把选用角色的名称与参考图 id 绑定到画面描述中提到该名称的分镜，作为人物资源。名称匹配沿用编辑器的整词最长匹配规则；任务中已有同名资源指向其他图片时保留用户的绑定、不覆盖；同一分镜不重复添加，资源总数不超过参考图上限；调用方指定跳过的分镜（首帧起拍的第 1 段不使用参考图）不绑定。没有变化时原样返回分镜数组。
 */
import {
  findVideoResourceMentions,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoResourceKind,
  type VideoShotResource,
  videoResourceCatalog,
} from '@knowframe/shared'

export interface CharacterBinding {
  name: string
  /** 本任务参考图 id */
  imageId: string
}

interface BindableShot {
  visual: string
  resources?: VideoShotResource[]
}

export function bindCharacterResources<T extends BindableShot>(
  shots: readonly T[],
  bindings: readonly CharacterBinding[],
  skipShots: ReadonlySet<number> = new Set(),
): readonly T[] {
  const catalog = new Map(videoResourceCatalog(shots).map(item => [item.name, item]))
  const candidates = bindings.flatMap(binding => {
    const existing = catalog.get(binding.name)
    if (existing) return existing.imageId === binding.imageId ? [existing] : []
    return [{ kind: VideoResourceKind.PERSON, name: binding.name, imageId: binding.imageId }]
  })
  if (!candidates.length) return shots
  const names = new Set(candidates.map(item => item.name))
  let changed = false
  const next = shots.map((shot, index) => {
    if (skipShots.has(index)) return shot
    const mentioned = findVideoResourceMentions(shot.visual, [...catalog.values(), ...candidates])
      .map(mention => mention.resource)
      .filter(resource => names.has(resource.name))
    const current = shot.resources ?? []
    const added: VideoShotResource[] = []
    for (const resource of mentioned) {
      if ([...current, ...added].some(item => item.name === resource.name)) continue
      if (!catalog.has(resource.name)) {
        if (catalog.size >= VIDEO_MAX_REFERENCE_IMAGES) continue
        catalog.set(resource.name, resource)
      }
      if (current.length + added.length >= VIDEO_MAX_REFERENCE_IMAGES) break
      added.push(resource)
    }
    if (!added.length) return shot
    changed = true
    return { ...shot, resources: [...current, ...added] }
  })
  return changed ? next : shots
}
