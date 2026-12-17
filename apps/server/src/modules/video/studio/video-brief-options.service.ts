/**
 * @file 对话创建脚本选项服务
 * @description 供首页对话工具在新建脚本会话中查询创建视频生成任务的可选项：创作模板、外贸预设（名称、用途、所属内容方向、建议时长）与外贸选项取值、内容与画面风格预设、投放位置、目标市场、输出语言、画幅、时长范围、镜头生成方式 / 引导方式 / 模型与表单默认值，以及本企业可选用的角色卡（只返回 id 与名称）；并校验 Agent 填写的角色卡存在且未归档。行业采集配置属于情报模块，由调用方自行补充。只读，不创建任务。
 */
import { Injectable } from '@nestjs/common'
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
  OUTPUT_LANGUAGE_OPTIONS,
  PUBLISH_MARKETS,
  PUBLISH_PLACEMENTS,
  VIDEO_CONTENT_STYLE_PRESETS,
  VIDEO_CONTENT_TEMPLATES,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_CLIP_AUDIO,
  VIDEO_DEFAULT_CONTENT_TEMPLATE,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_DURATION_OPTIONS,
  VIDEO_TRADE_PRESETS,
  VIDEO_VISUAL_STYLE_PRESETS,
  VideoAspectRatio,
  VideoCameraMotion,
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipSplitMode,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
} from '@knowframe/shared'
import { AssetLibraryService } from '@modules/asset/asset-library.service'

/** 提供给 Agent 的角色卡数量上限，避免占满上下文 */
const MAX_CHARACTERS = 30

export interface VideoBriefCharacterOption {
  id: string
  name: string
}

export interface VideoBriefOptions {
  defaults: Record<string, string | number | boolean>
  contentTemplates: Array<{ id: string; label: string; description: string }>
  tradePresets: Array<{
    id: string
    label: string
    purpose: string
    directions: readonly string[]
    durationRange: readonly [number, number]
  }>
  tradeOptions: Record<string, readonly string[]>
  contentStyles: Array<{ label: string; hint: string }>
  visualStyles: Array<{ label: string; hint: string }>
  placements: Array<{ id: string; label: string; recommended: string }>
  markets: Array<{ id: string; label: string }>
  outputLanguages: Array<{ id: string; label: string }>
  aspectRatios: readonly string[]
  duration: { minSec: number; maxSec: number; common: readonly number[] }
  clipSplitModes: Array<{ id: string; description: string }>
  clipGuideModes: Array<{ id: string; description: string }>
  clipModels: readonly string[]
  characters: VideoBriefCharacterOption[]
}

const CLIP_SPLIT_MODES = [
  { id: VideoClipSplitMode.SMART, description: '智能分组：同一场景的相邻镜头合并生成（默认）' },
  { id: VideoClipSplitMode.PER_SHOT, description: '逐镜头：每个镜头单独生成后拼接' },
  { id: VideoClipSplitMode.SINGLE, description: '整段：整条视频一次生成，适合短视频' },
]

const CLIP_GUIDE_MODES = [
  { id: VideoClipGuideMode.REFERENCE, description: '参考图：三视图与参考图交给模型参考（默认）' },
  {
    id: VideoClipGuideMode.FIRST_FRAME,
    description: '首帧：第一段严格从用户上传的首帧图开始，需要用户上传首帧图',
  },
]

@Injectable()
export class VideoBriefOptionsService {
  constructor(private readonly assets: AssetLibraryService) {}

  async options(): Promise<VideoBriefOptions> {
    return {
      defaults: {
        durationSec: VIDEO_DEFAULT_DURATION_SEC,
        aspectRatio: VIDEO_DEFAULT_ASPECT_RATIO,
        placement: DEFAULT_PUBLISH_PLACEMENT,
        market: DEFAULT_PUBLISH_MARKET,
        outputLanguage: DEFAULT_OUTPUT_LANGUAGE,
        contentTemplate: VIDEO_DEFAULT_CONTENT_TEMPLATE,
        clipSplitMode: VideoClipSplitMode.SMART,
        clipGuideMode: VideoClipGuideMode.REFERENCE,
        clipAudio: VIDEO_DEFAULT_CLIP_AUDIO,
        captionsEnabled: true,
      },
      contentTemplates: VIDEO_CONTENT_TEMPLATES.map(({ id, label, description }) => ({
        id,
        label,
        description,
      })),
      tradePresets: VIDEO_TRADE_PRESETS.map(preset => ({
        id: preset.id,
        label: preset.label,
        purpose: preset.purpose,
        directions: preset.directions,
        durationRange: preset.durationRange,
      })),
      tradeOptions: {
        primaryFormat: Object.values(VideoPrimaryFormat),
        pace: Object.values(VideoPace),
        tone: Object.values(VideoTone),
        cameraMotion: Object.values(VideoCameraMotion),
        ctaId: Object.values(VideoInquiryCtaId),
      },
      contentStyles: VIDEO_CONTENT_STYLE_PRESETS.map(({ label, hint }) => ({ label, hint })),
      visualStyles: VIDEO_VISUAL_STYLE_PRESETS.map(({ label, hint }) => ({ label, hint })),
      placements: PUBLISH_PLACEMENTS.map(placement => ({
        id: placement.id,
        label: placement.label,
        recommended: `${placement.recommended.durationSec} 秒 ${placement.recommended.aspectRatio}`,
      })),
      markets: PUBLISH_MARKETS.map(({ id, label }) => ({ id, label })),
      outputLanguages: OUTPUT_LANGUAGE_OPTIONS.map(({ id, label }) => ({ id, label })),
      aspectRatios: Object.values(VideoAspectRatio),
      duration: {
        minSec: VIDEO_DURATION_MIN_SEC,
        maxSec: VIDEO_DURATION_MAX_SEC,
        common: VIDEO_DURATION_OPTIONS,
      },
      clipSplitModes: CLIP_SPLIT_MODES,
      clipGuideModes: CLIP_GUIDE_MODES,
      clipModels: Object.values(VideoClipModel),
      characters: await this.assets.listActiveCharacters(MAX_CHARACTERS),
    }
  }

  /** 角色卡不存在时抛出 404，已归档时抛出 409，与创建任务时的校验一致 */
  async checkCharacters(ids: readonly string[]): Promise<VideoBriefCharacterOption[]> {
    return this.assets.pickCharacters(ids)
  }
}
