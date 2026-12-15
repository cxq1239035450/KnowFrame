/**
 * @file 镜头合成计划测试
 * @description 验证逐镜头、智能合并与整段素材的拼接和裁切、原声与静音、独立字幕烧录、素材范围校验及输出参数。不执行命令。
 */
import { WHOLE_VIDEO_SHOT_INDEX, type VideoShot } from '@knowframe/shared'
import {
  buildComposePlan,
  captionBoundaryFrame,
  type ComposePlanInput,
  needsCaptionFont,
} from '../compose/compose-plan'

it('字幕始末采用半开区间，切镜两侧连续，非整帧时间向上取帧', () => {
  const visible = (frame: number): boolean =>
    frame >= captionBoundaryFrame(0.4) && frame < captionBoundaryFrame(2.1)
  expect([11, 12, 38, 39, 62, 63].map(visible)).toEqual([false, true, true, true, true, false])
  expect(captionBoundaryFrame(0.401)).toBe(13)
  expect(captionBoundaryFrame(1.3)).toBe(39)
  expect(captionBoundaryFrame(2.101)).toBe(64)
})

const shots: VideoShot[] = [
  { startSec: 0, endSec: 1.3, visual: 'a', caption: '第一镜头' },
  { startSec: 1.3, endSec: 3, visual: 'b', caption: '' },
]

const base: ComposePlanInput = {
  clips: [
    { path: 'clip-0.mp4', shotIndex: 0, hasAudio: true },
    { path: 'clip-1.mp4', shotIndex: 1, hasAudio: false },
  ],
  shots,
  durationSec: 3,
  aspectRatio: '9:16',
  audio: true,
  burnCaptions: true,
  outputPath: 'out.mp4',
  fontFile: 'C:\\Windows\\Fonts\\msyh.ttc',
}

function graphOf(input: ComposePlanInput): string {
  const { args } = buildComposePlan(input)
  return args[args.indexOf('-filter_complex') + 1] ?? ''
}

describe('buildComposePlan 逐镜头', () => {
  it('字幕位置仅改变合成滤镜', () => {
    expect(graphOf({ ...base, captionPosition: 'left' })).toContain('x=w*0.07:y=h*0.93-text_h')
    expect(graphOf({ ...base, captionPosition: 'bottom' })).toContain(
      'x=(w-text_w)/2:y=h*0.93-text_h',
    )
    expect(graphOf({ ...base, captionPosition: 'top' })).toContain('y=h*0.08')
  })
  it('每段缩放留边到 720x1280，末帧补齐后按帧裁到镜头时长再拼接', () => {
    const plan = buildComposePlan(base)
    expect(plan).toMatchObject({ width: 720, height: 1280 })
    expect(plan.args.filter(arg => arg === '-i')).toHaveLength(2)
    const graph = graphOf(base)
    expect(graph).toContain(
      '[0:v]scale=720:1280:force_original_aspect_ratio=decrease,' +
        'pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,' +
        'tpad=stop_mode=clone:stop_duration=1.3,trim=end_frame=39,setpts=PTS-STARTPTS[v0]',
    )
    expect(graph).toContain('trim=end_frame=51,setpts=PTS-STARTPTS[v1]')
  })

  it('开启声音：有声素材取 [i:a] 并补齐裁切，无声素材用等长静音，与画面一起拼接', () => {
    const graph = graphOf(base)
    expect(graph).toContain(
      '[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,' +
        'atrim=duration=1.3,asetpts=PTS-STARTPTS[a0]',
    )
    expect(graph).toContain(
      'anullsrc=r=44100:cl=stereo,atrim=duration=1.7,asetpts=PTS-STARTPTS[a1]',
    )
    expect(graph).not.toContain('[1:a]')
    expect(graph).toContain('[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][a]')
  })

  it('关闭声音：不读取任何素材音轨，只拼接画面并输出整段静音音轨', () => {
    const graph = graphOf({ ...base, audio: false })
    expect(graph).not.toMatch(/\[\d+:a\]/)
    expect(graph).toContain('[v0][v1]concat=n=2:v=1:a=0[vc]')
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=3[a]')
  })

  it('字幕通过文本文件烧录在下方安全区，按镜头时间启用，空字幕不绘制', () => {
    const plan = buildComposePlan(base)
    expect(plan.textFiles).toEqual([{ name: 'caption-0.txt', content: '第一镜头' }])
    const graph = graphOf(base)
    expect(graph).toContain("fontfile='C\\:/Windows/Fonts/msyh.ttc':expansion=none")
    expect(graph).toContain('textfile=caption-0.txt')
    expect(graph).toContain("enable='gte(n\\,0)*lt(n\\,39)'")
    expect(graph).toContain('y=h*0.76-text_h/2')
    expect(graph).toMatch(/\[vc\]drawtext=.*,format=yuv420p\[v\]$/)
    expect(graph).not.toContain('KnowFrame')
  })

  it('独立字幕可跨镜头、留空，最后一条不延长到片尾', () => {
    const input = { ...base, captions: [{ startSec: 0.5, endSec: 2, caption: '剪辑字幕' }] }
    expect(buildComposePlan(input).textFiles.map(t => t.content)).toEqual(['剪辑字幕'])
    expect(graphOf(input)).toContain('gte(n\\,15)*lt(n\\,60)')
    expect(buildComposePlan({ ...base, captions: [], fontFile: undefined }).textFiles).toEqual([])
  })
  it('没有字幕时不需要字体，有字幕却没有字体时报错', () => {
    const silentShots = shots.map(shot => ({ ...shot, caption: ' ' }))
    expect(needsCaptionFont(silentShots, true)).toBe(false)
    expect(needsCaptionFont(shots, true)).toBe(true)
    const plan = buildComposePlan({ ...base, shots: silentShots, fontFile: undefined })
    expect(plan.textFiles).toEqual([])
    expect(graphOf({ ...base, shots: silentShots, fontFile: undefined })).toContain(
      '[vc]format=yuv420p[v]',
    )
    expect(() => buildComposePlan({ ...base, fontFile: undefined })).toThrow('字体')
  })

  it('关闭字幕烧录：即使有非空字幕也不绘制、不写文本文件、不需要字体，其余滤镜不变', () => {
    expect(needsCaptionFont(shots, false)).toBe(false)
    const off = { ...base, burnCaptions: false, fontFile: undefined }
    const plan = buildComposePlan(off)
    expect(plan.textFiles).toEqual([])
    expect(plan.args.join(' ')).not.toContain('drawtext')
    const graph = graphOf(off)
    expect(graph).toMatch(/\[vc\]format=yuv420p\[v\]$/)
    expect(graph).toContain('[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][a]')
    expect(graph.replace('[vc]format=yuv420p[v]', '')).toBe(
      graphOf(base).replace(/\[vc\]drawtext=.*$/, ''),
    )
  })

  it('素材数量或顺序与脚本不符时报错', () => {
    expect(() => buildComposePlan({ ...base, clips: base.clips.slice(0, 1) })).toThrow('数量')
    expect(() => buildComposePlan({ ...base, clips: [...base.clips].reverse() })).toThrow('顺序')
    expect(() => buildComposePlan({ ...base, clips: [] })).toThrow('没有可合成')
  })

  it('输出 H.264 + AAC、faststart，并限定总时长', () => {
    const { args } = buildComposePlan(base)
    expect(args).toEqual(
      expect.arrayContaining(['-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-c:a', 'aac']),
    )
    expect(args.slice(-5)).toEqual(['-t', '3', '-movflags', '+faststart', 'out.mp4'])
  })
})

describe('buildComposePlan 智能合并', () => {
  const grouped: ComposePlanInput = {
    ...base,
    shots: [
      { ...shots[0]!, endSec: 0.6 },
      { ...shots[0]!, startSec: 0.6, caption: '第二镜头' },
      { ...shots[1]!, startNewGroup: true, caption: '第三镜头' },
    ],
    clips: [
      { ...base.clips[0]!, shotEndIndex: 1 },
      { ...base.clips[1]!, shotIndex: 2 },
    ],
  }

  it('同组只裁切一次声画，组内字幕按原分镜切换', () => {
    const graph = graphOf(grouped)
    expect(graph.match(/trim=end_frame=/g)).toHaveLength(2)
    expect(graph).toContain('trim=end_frame=39,setpts=PTS-STARTPTS[v0]')
    expect(graph).toContain('trim=end_frame=51,setpts=PTS-STARTPTS[v1]')
    expect(graph).toContain('[0:a]aresample=44100')
    expect(graph).toContain('apad,atrim=duration=1.3,asetpts=PTS-STARTPTS[a0]')
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=1.7')
    expect(graph).toContain('[v0][a0][v1][a1]concat=n=2:v=1:a=1')
    expect(graph).toContain('gte(n\\,18)*lt(n\\,39)')
    expect(buildComposePlan(grouped).textFiles.map(file => file.content)).toEqual([
      '第一镜头',
      '第二镜头',
      '第三镜头',
    ])
  })

  it('拒绝重叠、越界、缺镜和错误的单镜范围', () => {
    for (const shotEndIndex of [undefined, 0, 2, 3]) {
      const clips = [{ ...grouped.clips[0]!, shotEndIndex }, grouped.clips[1]!]
      expect(() => buildComposePlan({ ...grouped, clips })).toThrow('范围')
    }
    expect(() => buildComposePlan({ ...grouped, clips: grouped.clips.slice(0, 1) })).toThrow('数量')
  })
})

describe('buildComposePlan 整段', () => {
  const whole: ComposePlanInput = {
    ...base,
    aspectRatio: '16:9',
    clips: [{ path: 'whole.mp4', shotIndex: WHOLE_VIDEO_SHOT_INDEX, hasAudio: true }],
  }

  it('一段素材铺满全片，裁到总时长，按 16:9 输出 1280x720', () => {
    const plan = buildComposePlan(whole)
    expect(plan).toMatchObject({ width: 1280, height: 720 })
    const graph = graphOf(whole)
    expect(graph).toContain('[0:v]scale=1280:720:force_original_aspect_ratio=decrease')
    expect(graph).toContain('tpad=stop_mode=clone:stop_duration=3,trim=end_frame=90')
    expect(graph).toContain('[0:a]aresample=44100')
    expect(graph).toContain('atrim=duration=3,asetpts=PTS-STARTPTS[a0]')
    expect(graph).toContain('[v0][a0]concat=n=1:v=1:a=1[vc][a]')
    expect(graph).toContain("enable='gte(n\\,0)*lt(n\\,39)'")
  })

  it('整段素材无声时开启声音也用静音补齐', () => {
    const graph = graphOf({ ...whole, clips: [{ ...whole.clips[0]!, hasAudio: false }] })
    expect(graph).not.toContain('[0:a]')
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=3,asetpts=PTS-STARTPTS[a0]')
  })
})
