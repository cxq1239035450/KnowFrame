/**
 * @file 成片配乐选择规则
 * @description 把包装选项中的 music 与 musicAssetId 映射为“不加配乐、自动生成配乐、从音乐库选择”三种方式，以及切换方式或曲目后的新包装选项。纯函数，不发起请求；曲目是否可用由服务端在合成时校验。
 */
import type { VideoFinish } from '@knowframe/shared'

export const FINISH_MUSIC_MODES = ['none', 'generated', 'library'] as const
export type FinishMusicMode = (typeof FINISH_MUSIC_MODES)[number]

export const FINISH_MUSIC_MODE_OPTIONS: { value: FinishMusicMode; label: string }[] = [
  { value: 'none', label: '不加配乐' },
  { value: 'generated', label: '自动生成配乐' },
  { value: 'library', label: '从音乐库选择' },
]

export function musicModeOf(finish: VideoFinish): FinishMusicMode {
  if (!finish.music) return 'none'
  return finish.musicAssetId ? 'library' : 'generated'
}

/** 选择音乐库时由调用方再给出曲目；未选曲目前保持原设置，避免提交一个没有曲目的“音乐库”配乐 */
export function withMusicMode(
  finish: VideoFinish,
  mode: Exclude<FinishMusicMode, 'library'>,
): VideoFinish {
  const { musicAssetId: _dropped, ...rest } = finish
  return { ...rest, music: mode === 'generated' }
}

export function withLibraryTrack(finish: VideoFinish, assetId: string): VideoFinish {
  return { ...finish, music: true, musicAssetId: assetId }
}
