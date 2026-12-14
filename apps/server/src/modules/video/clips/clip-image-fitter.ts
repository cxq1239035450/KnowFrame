/**
 * @file 镜头参考图比例适配
 * @description 提交镜头生成前检查三视图设定图、参考图与首帧图的宽高比：HappyWan 只接受 0.4～2.5 之间的图片（三视图设定图常常更宽），超出时居中补白边成新图存到 video-studio/clip-inputs/<生成任务 id>/<原图哈希>，快照改用新图。新图按原图哈希缓存，重试与恢复复用同一张，镜头请求哈希保持不变，不会因此重复付费。尺寸无法识别的图片原样使用。
 */
import { Inject, Injectable } from '@nestjs/common'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { readImageSize, sniffImage, type ImageSize } from '@utils/image.util'
import { sha256 } from '@utils/hash.util'
import { ImagePadder } from '../media/image-padder'
import { paddedImageKey, type ClipImageRef, type ClipPlanAssets } from './clip-plan'

export const CLIP_IMAGE_MIN_RATIO = 0.4
export const CLIP_IMAGE_MAX_RATIO = 2.5
/** 补边目标比例比上限留出余量，避免取整后仍落在边界外 */
const PAD_TARGET_RATIO = 2.4

const even = (value: number): number => Math.ceil(value / 2) * 2

/** 宽高比超出范围时返回补边后的画布尺寸（只增不减，保持原图完整），否则返回 null */
export function planAspectPad(size: ImageSize): ImageSize | null {
  const ratio = size.width / size.height
  if (ratio > CLIP_IMAGE_MAX_RATIO) {
    return { width: even(size.width), height: even(size.width / PAD_TARGET_RATIO) }
  }
  if (ratio < CLIP_IMAGE_MIN_RATIO) {
    return { width: even(size.height / PAD_TARGET_RATIO), height: even(size.height) }
  }
  return null
}

const CONTENT_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const

@Injectable()
export class ClipImageFitter {
  constructor(
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly padder: ImagePadder,
  ) {}

  async fitAssets(generationId: string, assets: ClipPlanAssets): Promise<ClipPlanAssets> {
    const references: ClipImageRef[] = []
    for (const ref of assets.references) references.push(await this.fit(generationId, ref))
    return {
      ...assets,
      ...(assets.sheet ? { sheet: await this.fit(generationId, assets.sheet) } : {}),
      references,
      ...(assets.firstFrame ? { firstFrame: await this.fit(generationId, assets.firstFrame) } : {}),
    }
  }

  private async fit(generationId: string, ref: ClipImageRef): Promise<ClipImageRef> {
    const bytes = await this.storage.get(ref.key)
    if (!bytes || sniffImage(bytes)?.extension !== ref.extension) return ref
    const size = readImageSize(bytes)
    const target = size && planAspectPad(size)
    if (!target) return ref
    const key = paddedImageKey(generationId, ref)
    const cached = await this.storage.get(key)
    if (cached) return { key, sha256: sha256(cached), extension: ref.extension }
    const padded = await this.padder.pad({ bytes, extension: ref.extension, ...target })
    await this.storage.put({ key, body: padded, contentType: CONTENT_TYPES[ref.extension] })
    return { key, sha256: sha256(padded), extension: ref.extension }
  }
}
