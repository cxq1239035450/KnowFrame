/**
 * @file 脚本写作设置比对
 * @description 比较写脚本时采用的镜头生成设置（服务端记录的 scriptSettings）与当前设置，列出会让脚本写法失配的差异，供页面提示按新设置重写脚本。模型为空表示沿用服务端默认，比较前按默认模型归一。纯函数。
 */
import type { VideoClipModel, VideoGeneration, VideoScriptSettings } from '@knowframe/shared'
import {
  CLIP_GUIDE_MODE_META,
  CLIP_MODEL_LABELS,
  CLIP_SPLIT_MODE_META,
  captionsLabel,
  clipAudioLabel,
} from './video-clips'

function modelLabel(model: VideoClipModel | null): string {
  return model ? CLIP_MODEL_LABELS[model] : '服务端默认'
}

/** 已保存任务当前的设置；首帧图是否存在来自参考图集合 */
export function currentScriptSettings(
  g: Pick<
    VideoGeneration,
    'clipAudio' | 'captionsEnabled' | 'clipSplitMode' | 'clipGuideMode' | 'clipModel'
  >,
  hasFirstFrame: boolean,
): VideoScriptSettings {
  return {
    clipAudio: g.clipAudio,
    captionsEnabled: g.captionsEnabled,
    clipSplitMode: g.clipSplitMode,
    clipGuideMode: g.clipGuideMode,
    clipModel: g.clipModel ?? null,
    hasFirstFrame,
  }
}

export function scriptSettingsChanges(
  written: VideoScriptSettings,
  current: VideoScriptSettings,
  defaultModel?: VideoClipModel,
): string[] {
  const changes: string[] = []
  const add = (label: string, from: string, to: string): void => {
    if (from !== to) changes.push(`${label}：${from} → ${to}`)
  }
  add('镜头声音', clipAudioLabel(written.clipAudio), clipAudioLabel(current.clipAudio))
  add('成片字幕', captionsLabel(written.captionsEnabled), captionsLabel(current.captionsEnabled))
  add(
    '生成方式',
    CLIP_SPLIT_MODE_META[written.clipSplitMode].label,
    CLIP_SPLIT_MODE_META[current.clipSplitMode].label,
  )
  add(
    '引导方式',
    CLIP_GUIDE_MODE_META[written.clipGuideMode].label,
    CLIP_GUIDE_MODE_META[current.clipGuideMode].label,
  )
  add(
    '模型',
    modelLabel(written.clipModel ?? defaultModel ?? null),
    modelLabel(current.clipModel ?? defaultModel ?? null),
  )
  add(
    '首帧图',
    written.hasFirstFrame ? '已上传' : '未上传',
    current.hasFirstFrame ? '已上传' : '未上传',
  )
  return changes
}
