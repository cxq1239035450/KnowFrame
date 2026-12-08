/**
 * @file 视频分析抽帧计划测试
 * @description 验证 ffprobe 参数与输出校验、关键帧时间点规划、单帧抽取的 ffmpeg 参数与时间码格式化。
 */
import {
  buildFrameArgs,
  buildProbeArgs,
  formatClock,
  frameFileName,
  parseProbeOutput,
  planFrameTimestamps,
  VideoProbeError,
} from '../analysis/video-frames'

describe('ffprobe', () => {
  it('只读取第一路画面的宽高与容器时长，输出 JSON', () => {
    expect(buildProbeArgs('source.mp4')).toEqual([
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:format=duration',
      '-of',
      'json',
      'source.mp4',
    ])
  })

  it('解析时长与尺寸，字符串数值转为数字，缺失或非法的时长为 null', () => {
    expect(
      parseProbeOutput(
        JSON.stringify({ streams: [{ width: 720, height: '1280' }], format: { duration: '9.5' } }),
      ),
    ).toEqual({ durationSec: 9.5, width: 720, height: 1280 })
    expect(parseProbeOutput(JSON.stringify({ streams: [{ width: 640 }], format: {} }))).toEqual({
      durationSec: null,
      width: 640,
      height: null,
    })
    expect(
      parseProbeOutput(JSON.stringify({ streams: [{}], format: { duration: 'N/A' } })).durationSec,
    ).toBeNull()
  })

  it('不是 JSON、结构不对或没有画面轨道时抛出 VideoProbeError', () => {
    expect(() => parseProbeOutput('oops')).toThrow(VideoProbeError)
    expect(() => parseProbeOutput(JSON.stringify({ streams: 'x' }))).toThrow('格式无法识别')
    expect(() => parseProbeOutput(JSON.stringify({ streams: [] }))).toThrow('没有画面轨道')
  })
})

describe('planFrameTimestamps', () => {
  it('在 (i + 0.5) / n 处均匀取帧', () => {
    expect(planFrameTimestamps(10, 4)).toEqual([1.25, 3.75, 6.25, 8.75])
    expect(planFrameTimestamps(3, 8)[0]).toBe(0.188)
  })

  it('时长未知时只取第一帧', () => {
    expect(planFrameTimestamps(null, 8)).toEqual([0])
  })
})

describe('buildFrameArgs', () => {
  it('先定位再输入，只输出一帧，长边不超过 768 且不放大', () => {
    const args = buildFrameArgs({
      inputFile: 'source.mp4',
      timeSec: 1.25,
      outputFile: 'frame-01.jpg',
    })
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'))
    expect(args).toEqual(expect.arrayContaining(['-ss', '1.250', '-frames:v', '1']))
    expect(args[args.indexOf('-vf') + 1]).toBe(
      "scale='min(768,iw)':'min(768,ih)':force_original_aspect_ratio=decrease",
    )
    expect(args.at(-1)).toBe('frame-01.jpg')
    expect(frameFileName(0)).toBe('frame-01.jpg')
    expect(frameFileName(11)).toBe('frame-12.jpg')
  })
})

describe('formatClock', () => {
  it('格式化为 m:ss 或 m:ss.s', () => {
    expect(formatClock(3)).toBe('0:03')
    expect(formatClock(75.6)).toBe('1:16')
    expect(formatClock(1.25, { tenths: true })).toBe('0:01.3')
    expect(formatClock(61.04, { tenths: true })).toBe('1:01.0')
    expect(formatClock(-1)).toBe('0:00')
  })
})
