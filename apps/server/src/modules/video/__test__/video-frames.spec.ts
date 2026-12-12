/**
 * @file 视频分析抽帧计划测试
 * @description 验证 ffprobe 参数与输出校验、镜头切换检测的参数与输出解析、按镜头规划关键帧（首尾两帧、短镜头一帧、超过上限、补帧到下限）、均匀时间点规划、单帧抽取的 ffmpeg 参数与时间码格式化。
 */
import {
  buildFrameArgs,
  buildProbeArgs,
  buildSceneDetectArgs,
  formatClock,
  frameFileName,
  parseProbeOutput,
  parseSceneCuts,
  planFrameTimestamps,
  planSceneFrames,
  planShots,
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

describe('镜头切换检测', () => {
  it('缩小画面后按 scene 分数筛选，并把选中帧的时间写入文件', () => {
    const args = buildSceneDetectArgs({
      inputFile: 'source.mp4',
      threshold: 0.3,
      outputFile: 'scenes.txt',
    })
    expect(args).toEqual(expect.arrayContaining(['-i', 'source.mp4', '-an', '-f', 'null']))
    expect(args[args.indexOf('-vf') + 1]).toBe(
      "scale=320:-2,select='gt(scene,0.3)',metadata=print:file=scenes.txt",
    )
  })

  it('解析 pts_time 为排序去重后的切点，忽略 0 秒', () => {
    const output = [
      'frame:0    pts:15360   pts_time:1.5',
      'lavfi.scene_score=0.717268',
      'frame:1    pts:46080   pts_time:4.5',
      'frame:2    pts:0   pts_time:0',
      'frame:3    pts:15360   pts_time:1.5',
    ].join('\n')
    expect(parseSceneCuts(output)).toEqual([1.5, 4.5])
    expect(parseSceneCuts('')).toEqual([])
  })
})

describe('planShots', () => {
  it('按切点划分镜头，忽略离片头片尾或上一个切点不到 0.3 秒的切点', () => {
    expect(planShots(10, [4])).toEqual([
      { startSec: 0, endSec: 4 },
      { startSec: 4, endSec: 10 },
    ])
    expect(planShots(10, [0.1, 4, 4.2, 9.9])).toEqual([
      { startSec: 0, endSec: 4 },
      { startSec: 4, endSec: 10 },
    ])
    expect(planShots(10, [])).toEqual([{ startSec: 0, endSec: 10 }])
  })
})

describe('planSceneFrames', () => {
  it('每个镜头取开头与结尾两帧，短镜头取中间一帧', () => {
    const plan = planSceneFrames(10, [4, 9], { minFrames: 2, maxFrames: 24 })
    expect(plan.shots).toHaveLength(3)
    expect(plan.frames).toEqual([
      { timeSec: 0.3, shot: 0, role: 'start' },
      { timeSec: 3.7, shot: 0, role: 'end' },
      { timeSec: 4.3, shot: 1, role: 'start' },
      { timeSec: 8.7, shot: 1, role: 'end' },
      { timeSec: 9.5, shot: 2, role: 'middle' },
    ])
  })

  it('两帧总数超过上限时每个镜头一帧，镜头仍超过上限时均匀挑选', () => {
    const cuts = Array.from({ length: 9 }, (_, index) => (index + 1) * 2)
    const perShot = planSceneFrames(20, cuts, { minFrames: 1, maxFrames: 12 })
    expect(perShot.frames).toHaveLength(10)
    expect(perShot.frames.every(frame => frame.role === 'middle')).toBe(true)

    const picked = planSceneFrames(20, cuts, { minFrames: 1, maxFrames: 4 })
    expect(picked.frames.map(frame => frame.shot)).toEqual([1, 3, 6, 8])
    expect(picked.frames.map(frame => frame.timeSec)).toEqual([3, 7, 13, 17])
  })

  it('镜头太少时按时长补帧到下限，补在离已有关键帧最远的位置', () => {
    const plan = planSceneFrames(10, [], { minFrames: 4, maxFrames: 24 })
    expect(plan.frames.map(frame => frame.timeSec)).toEqual([0.3, 3.75, 6.25, 9.7])
    expect(plan.frames.map(frame => frame.role)).toEqual(['start', 'middle', 'middle', 'end'])
    expect(plan.frames.every(frame => frame.shot === 0)).toBe(true)
  })

  it('下限大于上限时以上限为准；时长未知时只取第一帧', () => {
    expect(planSceneFrames(10, [], { minFrames: 8, maxFrames: 3 }).frames).toHaveLength(3)
    expect(planSceneFrames(null, [2], { minFrames: 4, maxFrames: 8 })).toEqual({
      shots: [],
      frames: [{ timeSec: 0, shot: null, role: 'middle' }],
    })
  })
})
