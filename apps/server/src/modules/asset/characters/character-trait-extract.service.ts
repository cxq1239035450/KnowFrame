/**
 * @file 角色图片特征提取服务
 * @description 读取上传的角色照片或素材库已有图片（合计 1 至 CHARACTER_MAX_EXTRACT_IMAGES 张），校验图片签名与大小后调用视觉 Agent 识别可见的人物外观与服装配饰，规整并截断到角色设定长度上限后返回草稿。本服务不创建角色、不写入素材库，供新建角色前一步提取设定或为已有角色补全设定使用。
 */
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { z } from 'zod'
import {
  ASSET_MAX_UPLOAD_BYTES,
  CHARACTER_MAX_EXTRACT_IMAGES,
  CHARACTER_MAX_TRAIT,
  ErrorCode,
  type ExtractCharacterTraitsRequest,
  type ExtractedCharacterTraits,
  ExtractedCharacterTraitsSchema,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { IntegrationError } from '@integrations/integration.error'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { AssetLibraryService, type UploadedAssetFile } from '../asset-library.service'

/** codex 结构化输出要求对象禁止额外属性且 required 列全 */
export const CHARACTER_TRAITS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    appearance: { type: 'string' },
    wardrobe: { type: 'string' },
  },
  required: ['appearance', 'wardrobe'],
  additionalProperties: false,
}

const RawTraitsSchema = z.object({
  appearance: z.string(),
  wardrobe: z.string(),
})

const EXTRACT_CHARACTER_TRAITS_PROMPT = [
  '请仔细观察提供的角色参考图片，仅根据画面中清晰可见的事实提取同一主要人物的「外观」与「服装」设定，供后续视频分镜与角色三视图保持人物一致。',
  '- appearance（外观）：概括年龄段、性别特征、脸型、五官特征、发型发色、肤色、体型等固定外貌特征；不写服装、背景与临时动作。',
  '- wardrobe（服装）：概括上衣、下装、鞋履、配饰（眼镜、安全帽、工牌、首饰等）的款式、颜色与材质细节；画面未拍到的下半身或细节不要臆测。',
  `- 每项用简洁准确的中文填写，不超过 ${CHARACTER_MAX_TRAIT} 字；如果图片中没有可辨识的人物，对应字段返回空字符串。`,
].join('\n')

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

const clipTrait = (text: string): string => text.trim().slice(0, CHARACTER_MAX_TRAIT).trim()

@Injectable()
export class CharacterTraitExtractService {
  private readonly logger = new Logger(CharacterTraitExtractService.name)
  private readonly timeoutMs: number

  constructor(
    private readonly assets: AssetLibraryService,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('VIDEO_REVIEW_VISUAL_TIMEOUT_MS', { infer: true })
  }

  async extract(
    files: readonly UploadedAssetFile[] | undefined,
    input: ExtractCharacterTraitsRequest,
  ): Promise<ExtractedCharacterTraits> {
    const uploads = files ?? []
    const assetIds = input.assetIds ?? []
    const total = uploads.length + assetIds.length
    if (total === 0) throw validationFailed('请至少提供一张角色图片')
    if (total > CHARACTER_MAX_EXTRACT_IMAGES) {
      throw validationFailed(`一次最多根据 ${CHARACTER_MAX_EXTRACT_IMAGES} 张图片提取设定`)
    }

    const frames: ImageAsset[] = []
    const hashes: string[] = []
    for (const file of uploads) {
      const loaded = this.loadUpload(file)
      frames.push(loaded.frame)
      hashes.push(loaded.hash)
    }
    for (const assetId of assetIds) {
      const loaded = await this.loadAsset(assetId)
      frames.push(loaded.frame)
      hashes.push(loaded.hash)
    }

    const digest = sha256(Buffer.from(hashes.join('|'))).slice(0, 24)
    const result = await this.agent.analyzeVideo({
      idempotencyKey: `character-traits-${digest}`,
      prompt: EXTRACT_CHARACTER_TRAITS_PROMPT,
      outputSchema: CHARACTER_TRAITS_JSON_SCHEMA,
      frames,
      timeoutMs: this.timeoutMs,
    })
    const raw = RawTraitsSchema.safeParse(result.output)
    if (!raw.success) {
      throw new IntegrationError('agent', '角色图片特征提取结果格式不正确，请重试', true)
    }
    const traits = ExtractedCharacterTraitsSchema.parse({
      appearance: clipTrait(raw.data.appearance),
      wardrobe: clipTrait(raw.data.wardrobe),
    })
    this.logger.log({
      msg: '已从图片提取角色外观与服装',
      images: frames.length,
      engine: result.engine,
      durationMs: result.durationMs,
    })
    return traits
  }

  private loadUpload(file: UploadedAssetFile): { frame: ImageAsset; hash: string } {
    const bytes = file?.buffer
    if (!bytes?.length) throw validationFailed('上传的图片内容为空')
    if (bytes.length > ASSET_MAX_UPLOAD_BYTES) {
      throw validationFailed(`图片不能超过 ${ASSET_MAX_UPLOAD_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffImage(bytes)
    if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
    return {
      frame: { bytes, extension: sniffed.extension },
      hash: sha256(bytes),
    }
  }

  private async loadAsset(assetId: string): Promise<{ frame: ImageAsset; hash: string }> {
    const picked = await this.assets.pickImage(assetId)
    const bytes = await this.storage.get(picked.storageKey)
    const sniffed = bytes ? sniffImage(bytes) : null
    if (!bytes || !sniffed) {
      throw new IntegrationError('storage', '角色参考素材文件缺失或格式无效', false)
    }
    return {
      frame: { bytes, extension: sniffed.extension },
      hash: picked.sha256,
    }
  }
}
