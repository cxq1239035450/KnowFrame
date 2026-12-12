/**
 * @file 镜头素材生成计划测试
 * @description 验证逐镜头与整段两种生成方式、参考图与首帧两种引导方式的配图规则（第一段在首帧模式下只带首帧，参考图模式下首帧作为图1；其余段带设定图与参考图）、提示词中 图1、图2… 编号与图片顺序一致、整段时间轴文案与 45 秒上限、原生声音开关（开启才带 audio 与声音提示词）、字幕烧录开关（开启时提示词不变，关闭时要求画面无文字）；不调用外部服务。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  WHOLE_VIDEO_SHOT_INDEX,
  type VideoShot,
} from '@knowframe/shared'
import { sha256 } from '@utils/hash.util'
import {
  type ClipImageRef,
  type ClipPlanAssets,
  type ClipPlanInput,
  CLIP_AUDIO_PROMPT,
  describeReferences,
  planClipInputs,
} from '../clips/clip-plan'

const refOf = (name: string): ClipImageRef => ({
  key: `video-studio/generations/g/${name}.png`,
  sha256: sha256(Buffer.from(name)),
  extension: 'png',
})

const shots: VideoShot[] = [
  { startSec: 0, endSec: 2, visual: '特写', caption: '字幕一' },
  { startSec: 2, endSec: 5, visual: '全景', caption: '字幕二' },
]

const base: ClipPlanInput = {
  shots,
  videoPrompt: '写实',
  negativePrompt: null,
  aspectRatio: '9:16',
  splitMode: VideoClipSplitMode.PER_SHOT,
  guideMode: VideoClipGuideMode.REFERENCE,
  audio: false,
}

const assets: ClipPlanAssets = {
  sheet: refOf('sheet'),
  references: [refOf('ref-1')],
  firstFrame: refOf('first-frame'),
}

describe('planClipInputs 逐镜头', () => {
  it('参考图模式：每段都带设定图与参考图，提示词编号与图片顺序一致', () => {
    const planned = planClipInputs({
      ...base,
      assets: { sheet: assets.sheet, references: assets.references },
    })
    expect(planned.map(clip => clip.shotIndex)).toEqual([0, 1])
    for (const clip of planned) {
      expect(clip.input.references).toEqual([assets.sheet, ...assets.references])
      expect(clip.input).not.toHaveProperty('firstFrame')
      expect(clip.input.description).toContain('图1 是产品三视图设定图')
      expect(clip.input.description).toContain('图2 是补充参考图')
    }
    expect(planned[0]?.input.description).toContain('特写')
    expect(planned[0]?.input.durationSec).toBe(2)
    expect(planned[1]?.input.durationSec).toBe(3)
  })

  it('参考图模式有首帧图时第一段把它作为图1，其余段不带', () => {
    const withFrame = planClipInputs({ ...base, assets })
    expect(withFrame[0]?.input.references).toEqual([
      assets.firstFrame,
      assets.sheet,
      ...assets.references,
    ])
    expect(withFrame[0]?.input.description).toContain('图1 是首帧画面，视频开头画面需与图1一致')
    expect(withFrame[0]?.input.description).toContain('图2 是产品三视图设定图')
    expect(withFrame[0]?.input.description).toContain('图3 是补充参考图')
    expect(withFrame[1]?.input.references).toEqual([assets.sheet, ...assets.references])
  })

  it('首帧模式：第一段只带首帧图，其余段带参考图；缺少首帧图时报错', () => {
    const planned = planClipInputs({
      ...base,
      guideMode: VideoClipGuideMode.FIRST_FRAME,
      assets,
    })
    expect(planned[0]?.input).toMatchObject({ firstFrame: assets.firstFrame })
    expect(planned[0]?.input).not.toHaveProperty('references')
    expect(planned[0]?.input.description).not.toContain('参考图说明')
    expect(planned[1]?.input.references).toEqual([assets.sheet, ...assets.references])

    expect(() =>
      planClipInputs({
        ...base,
        guideMode: VideoClipGuideMode.FIRST_FRAME,
        assets: { sheet: assets.sheet, references: [] },
      }),
    ).toThrow('首帧模式需要先上传首帧图')
  })

  it('超过 45 秒的镜头在任何付费提交前报错，45 秒整可以通过', () => {
    expect(() =>
      planClipInputs({
        ...base,
        shots: [{ startSec: 0, endSec: 46, visual: '长镜头', caption: '' }],
      }),
    ).toThrow('45 秒')
    expect(
      planClipInputs({
        ...base,
        shots: [{ startSec: 0, endSec: 45, visual: '长镜头', caption: '' }],
      }),
    ).toHaveLength(1)
  })
})

describe('planClipInputs 整段', () => {
  const single: ClipPlanInput = { ...base, splitMode: VideoClipSplitMode.SINGLE }

  it('所有镜头写成时间轴一次生成，记为 WHOLE_VIDEO_SHOT_INDEX', () => {
    const planned = planClipInputs({ ...single, assets })
    expect(planned).toHaveLength(1)
    const clip = planned[0]!
    expect(clip.shotIndex).toBe(WHOLE_VIDEO_SHOT_INDEX)
    expect(clip.input.durationSec).toBe(5)
    expect(clip.input.description).toContain('0–2 秒：特写')
    expect(clip.input.description).toContain('2–5 秒：全景')
    expect(clip.input.references).toEqual([assets.firstFrame, assets.sheet, ...assets.references])
  })

  it('没有画面的镜头用字幕补充，都没有时跳过该镜头', () => {
    const planned = planClipInputs({
      ...single,
      shots: [
        { startSec: 0, endSec: 2, visual: '', caption: '只有字幕' },
        { startSec: 2, endSec: 4, visual: '', caption: '' },
        { startSec: 4, endSec: 5, visual: '收尾', caption: '' },
      ],
    })
    expect(planned[0]?.input.description).toContain('0–2 秒：只有字幕')
    expect(planned[0]?.input.description).not.toContain('2–4 秒')
    expect(planned[0]?.input.description).toContain('4–5 秒：收尾')
  })

  it('整段超过 45 秒时提示改为逐镜头生成', () => {
    expect(() =>
      planClipInputs({
        ...single,
        shots: [{ startSec: 0, endSec: 50, visual: '长', caption: '' }],
      }),
    ).toThrow('整段时长超过 45 秒，请改为逐镜头生成')
  })

  it('不提供配图时只校验时长与提示词（渲染预检）', () => {
    const planned = planClipInputs(single)
    expect(planned[0]?.input).not.toHaveProperty('references')
    expect(planned[0]?.input.description).not.toContain('参考图说明')
  })
})

describe('describeReferences', () => {
  it('按角色与顺序生成 图1、图2… 说明，多张补充参考图合并为区间', () => {
    expect(describeReferences(['sheet'])).toBe(
      '参考图说明：图1 是产品三视图设定图（同一件产品的正面、侧面、背面并排），只用来确定产品外观，视频中的产品外观必须与之完全一致；画面中只出现一件产品，不要复刻设定图的并排排版和白底。',
    )
    expect(describeReferences(['first', 'sheet', 'extra', 'extra'])).toBe(
      '参考图说明：图1 是首帧画面，视频开头画面需与图1一致；' +
        '图2 是产品三视图设定图（同一件产品的正面、侧面、背面并排），只用来确定产品外观，视频中的产品外观必须与之完全一致；画面中只出现一件产品，不要复刻设定图的并排排版和白底；' +
        '图3–图4 是补充参考图（产品细节或使用场景）。',
    )
    expect(describeReferences([])).toBe('')
  })
})

describe('planClipInputs 原生声音', () => {
  it('关闭声音时不带 audio 字段，提示词不出现任何声音描述', () => {
    for (const clip of planClipInputs({ ...base, assets })) {
      expect(clip.input).not.toHaveProperty('audio')
      expect(clip.input.description).not.toContain('声音')
    }
  })

  it('开启声音时每段带 audio 并在提示词末尾要求环境声与动作声、不要旁白与背景音乐', () => {
    const planned = planClipInputs({ ...base, audio: true, assets })
    for (const clip of planned) {
      expect(clip.input.audio).toBe(true)
      expect(clip.input.description.endsWith(CLIP_AUDIO_PROMPT)).toBe(true)
    }
    expect(CLIP_AUDIO_PROMPT).toContain('不要旁白')
    expect(CLIP_AUDIO_PROMPT).toContain('不要背景音乐')
    const [whole] = planClipInputs({ ...base, splitMode: VideoClipSplitMode.SINGLE, audio: true })
    expect(whole?.input).toMatchObject({ audio: true })
    expect(whole?.input.description).toContain(CLIP_AUDIO_PROMPT)
  })
})

describe('planClipInputs 负面提示词', () => {
  it('负面提示词写入 Avoid，字幕文字不进入提示词', () => {
    const [clip] = planClipInputs({ ...base, negativePrompt: 'blurry' })
    expect(clip?.input.description).toBe('特写\n写实\nAvoid: blurry')
    expect(clip?.input.description).not.toContain('字幕一')
  })
})

describe('planClipInputs 边界', () => {
  it('没有镜头时报错', () => {
    expect(() => planClipInputs({ ...base, shots: [] })).toThrow('没有可生成的镜头')
  })
})
