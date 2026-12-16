/**
 * @file 配乐闪避测试
 * @description 验证旁白时间窗的筛选、裁切、合并与数量上限，以及配乐音量包络表达式。不执行命令。
 */
import {
  DUCK_MAX_WINDOWS,
  duckingVolumeExpr,
  MUSIC_LEVEL,
  SIDECHAIN_DUCKING,
  speechWindows,
} from '../compose/music-ducking'

describe('speechWindows', () => {
  it('跳过不可朗读的字幕，裁到成片时长并按时间排序', () => {
    const windows = speechWindows(
      [
        { startSec: 5, endSec: 7, caption: '第二句' },
        { startSec: -1, endSec: 1, caption: '第一句' },
        { startSec: 2, endSec: 3, caption: ' …… ' },
        { startSec: 9, endSec: 12, caption: 'tail' },
      ],
      10,
    )
    expect(windows).toEqual([
      { startSec: 0, endSec: 1 },
      { startSec: 5, endSec: 7 },
      { startSec: 9, endSec: 10 },
    ])
  })

  it('间隔过短的相邻句合并为一个窗口，避免配乐忽高忽低', () => {
    const windows = speechWindows(
      [
        { startSec: 0, endSec: 1, caption: 'a' },
        { startSec: 1.2, endSec: 2, caption: 'b' },
        { startSec: 3, endSec: 4, caption: 'c' },
      ],
      5,
    )
    expect(windows).toEqual([
      { startSec: 0, endSec: 2 },
      { startSec: 3, endSec: 4 },
    ])
  })

  it('窗口超过上限时优先合并间隔最短的一对', () => {
    const cues = [
      { startSec: 0, endSec: 1, caption: 'a' },
      { startSec: 3, endSec: 4, caption: 'b' },
      { startSec: 4.6, endSec: 5, caption: 'c' },
      { startSec: 8, endSec: 9, caption: 'd' },
    ]
    expect(speechWindows(cues, 10, 3)).toEqual([
      { startSec: 0, endSec: 1 },
      { startSec: 3, endSec: 5 },
      { startSec: 8, endSec: 9 },
    ])
    const many = Array.from({ length: 200 }, (_, i) => ({
      startSec: i,
      endSec: i + 0.5,
      caption: '句子',
    }))
    expect(speechWindows(many, 200)).toHaveLength(DUCK_MAX_WINDOWS)
  })
})

describe('duckingVolumeExpr', () => {
  it('没有旁白时保持句间音量', () => {
    expect(duckingVolumeExpr([])).toBe(String(MUSIC_LEVEL))
  })

  it('每个窗口是首尾带渐变的梯形，片头窗口的渐变从负时间开始', () => {
    expect(
      duckingVolumeExpr([
        { startSec: 0, endSec: 1 },
        { startSec: 2, endSec: 3.5 },
      ]),
    ).toBe(
      '0.7-0.48*(clip((t+0.15)/0.15,0,1)*clip((1.15-t)/0.15,0,1)+' +
        'clip((t-1.85)/0.15,0,1)*clip((3.65-t)/0.15,0,1))',
    )
  })

  it('原声闪避使用侧链压缩', () => {
    expect(SIDECHAIN_DUCKING).toMatch(/^sidechaincompress=/)
  })
})
