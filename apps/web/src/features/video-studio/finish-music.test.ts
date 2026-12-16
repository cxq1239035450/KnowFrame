/**
 * @file 成片配乐选择规则测试
 * @description 覆盖三种配乐方式的识别，以及切换方式、选择曲目后包装选项中的 music 与 musicAssetId。
 */
import { describe, expect, it } from 'vitest'
import { musicModeOf, withLibraryTrack, withMusicMode } from './finish-music'

const trackId = '1f0256d9-1437-4a99-8239-1c88ed8d5dbc'

describe('finish-music', () => {
  it('按 music 与 musicAssetId 识别配乐方式', () => {
    expect(musicModeOf({})).toBe('none')
    expect(musicModeOf({ music: false, musicAssetId: trackId })).toBe('none')
    expect(musicModeOf({ music: true })).toBe('generated')
    expect(musicModeOf({ music: true, musicAssetId: trackId })).toBe('library')
  })

  it('切换为不加或自动生成时去掉曲目，其余包装不变', () => {
    const finish = { titleCard: true, music: true, musicAssetId: trackId, narration: true }
    expect(withMusicMode(finish, 'none')).toEqual({
      titleCard: true,
      music: false,
      narration: true,
    })
    expect(withMusicMode(finish, 'generated')).toEqual({
      titleCard: true,
      music: true,
      narration: true,
    })
  })

  it('选择曲目后开启配乐并记录曲目', () => {
    expect(withLibraryTrack({ titleCard: true }, trackId)).toEqual({
      titleCard: true,
      music: true,
      musicAssetId: trackId,
    })
  })
})
