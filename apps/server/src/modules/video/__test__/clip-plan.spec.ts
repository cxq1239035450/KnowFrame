/**
 * @file 镜头素材生成计划测试
 * @description 离线验证逐镜、整段与智能分组的时间轴、跨段衔接、首帧与参考图编号、声音设置，以及按镜头生成服务能力（单段时长、参考图数量、提示词长度）校验的上限。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  WHOLE_VIDEO_SHOT_INDEX,
  type VideoShot,
} from '@knowframe/shared'
import { HAPPYWAN_CAPABILITIES } from '@integrations/video-gen/video-gen.port'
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

describe('分镜资源与模型图片编号', () => {
  it('图库超过六张时只向每段发送实际引用的图片，按本段重新编号', () => {
    const ids = Array.from({ length: 9 }, (_, i) => 'id' + i)
    const references = ids.map(refOf)
    const plan = planClipInputs({
      ...base,
      shots: shots.map((shot, i) => ({
        ...shot,
        visual: '展厅',
        resources: [{ name: '展厅', kind: 'scene', imageId: ids[8 - i]! }],
      })),
      assets: { sheet: assets.sheet, references, referenceIds: ids },
    })
    expect(plan[0]?.input.references).toEqual([assets.sheet, references[8]])
    expect(plan[1]?.input.references).toEqual([assets.sheet, references[7]])
    expect(plan[0]?.input.description).toContain('展厅」参照图2')
  })
  it('绑定分镜资源时在六张以内也只发本段引用图片，新增第七张参考图不改变前序镜头快照', () => {
    const ids = Array.from({ length: 7 }, (_, i) => 'img-' + i)
    const references = ids.map(refOf)
    const twoShots: VideoShot[] = [
      {
        startSec: 0,
        endSec: 3,
        visual: '展厅全景',
        caption: '',
        resources: [{ name: '展厅', kind: 'scene', imageId: ids[0]! }],
      },
      {
        startSec: 3,
        endSec: 6,
        visual: '车间特写',
        caption: '',
        resources: [{ name: '车间', kind: 'scene', imageId: ids[1]! }],
      },
    ]
    const withTwo = planClipInputs({
      ...base,
      shots: twoShots,
      assets: {
        sheet: assets.sheet,
        references: references.slice(0, 2),
        referenceIds: ids.slice(0, 2),
      },
    })
    const withSeven = planClipInputs({
      ...base,
      shots: [
        ...twoShots,
        {
          startSec: 6,
          endSec: 9,
          visual: '新镜头使用 img-6',
          caption: '',
          resources: [{ name: 'img-6', kind: 'prop', imageId: ids[6]! }],
        },
      ],
      assets: { sheet: assets.sheet, references, referenceIds: ids },
    })
    expect(withTwo[0]?.input).toEqual(withSeven[0]?.input)
    expect(withTwo[1]?.input).toEqual(withSeven[1]?.input)
  })
  it('单镜使用七张图时在送审前拦截，不丢图片', () => {
    const ids = Array.from({ length: 7 }, (_, i) => 'id' + i)
    expect(() =>
      planClipInputs({
        ...base,
        shots: [
          {
            startSec: 0,
            endSec: 3,
            visual: ids.join(' '),
            caption: '',
            resources: ids.map(name => ({ name, imageId: name, kind: 'prop' })),
          },
        ],
        assets: { sheet: assets.sheet, referenceIds: ids, references: ids.map(refOf) },
      }),
    ).toThrow('超过 6 张')
  })
  const referenceIds = [
    '6a913142-8aca-44d7-9111-ee5c7b6aec78',
    '729bdf2b-520d-4d7e-9fc5-cab867b70f68',
  ]
  const pictures = { ...assets, referenceIds, references: [refOf('ref-1'), refOf('ref-2')] }
  const bound: VideoShot[] = shots.map(shot => ({
    ...shot,
    visual: '女生在咖啡馆\n拿起杯子，女生看向镜头',
    resources: [
      { name: '女', kind: 'person', imageId: referenceIds[0]! },
      { name: '女生', kind: 'person', imageId: referenceIds[1]!, fileName: 'private-name.png' },
      { name: '咖啡馆', kind: 'scene', imageId: referenceIds[0]! },
      { name: '杯子', kind: 'prop', imageId: referenceIds[1]! },
      { name: '书桌', kind: 'prop', imageId: referenceIds[0]! },
    ],
  }))

  it('首段可带首帧，其他分镜从设定图起算，只绑定最长命中且不泄露文件名或编号', () => {
    const [first, second] = planClipInputs({ ...base, assets: pictures, shots: bound })
    expect(first!.input.description).toContain('女生在咖啡馆\n拿起杯子')
    expect(first!.input.description).toContain('人物「女生」参照图4')
    expect(first!.input.description).toContain('场景「咖啡馆」参照图3')
    expect(first!.input.description).not.toContain('人物「女」')
    expect(first!.input.description).not.toContain('书桌')
    expect(first!.input.description.match(/人物「女生」/g)).toHaveLength(1)
    expect(second!.input.description).toContain('道具「杯子」参照图3')
    expect(second!.input.description).toContain('场景「咖啡馆」参照图2')
    expect(second!.input.references).toEqual([pictures.sheet, ...pictures.references])
    for (const hidden of ['private-name.png', ...referenceIds])
      expect(JSON.stringify(first!.input)).not.toContain(hidden)
  })

  it('整段按同一套配图编号，允许同名资源按分镜分别对应不同的参考图', () => {
    const swap: VideoShot = {
      ...bound[1]!,
      resources: [{ name: '女生', kind: 'person', imageId: referenceIds[0]! }],
    }
    const [clip] = planClipInputs({
      ...base,
      splitMode: VideoClipSplitMode.SINGLE,
      assets: pictures,
      shots: [bound[0]!, swap],
    })
    expect(clip!.input.description).toMatch(
      /0–2 秒[\s\S]+人物「女生」参照图4[\s\S]+2–5 秒[\s\S]+人物「女生」参照图3/,
    )
  })

  it('首帧优先只在后续段绑定图片，整段模式不引用未交给模型的图', () => {
    const input = {
      ...base,
      assets: pictures,
      shots: bound,
      guideMode: VideoClipGuideMode.FIRST_FRAME,
    }
    const [first, next] = planClipInputs(input)
    expect(first!.input.references).toBeUndefined()
    expect(first!.input.description).not.toContain('分镜资源')
    expect(next!.input.description).toContain('人物「女生」参照图3')
    const [single] = planClipInputs({ ...input, splitMode: VideoClipSplitMode.SINGLE })
    expect(single!.input.description).not.toContain('分镜资源')
    expect(single!.input.firstFrame).toEqual(pictures.firstFrame)
  })

  it('校验合并后的实际长度，包含资源说明；超限时指出镜头和处理方式', () => {
    const long = bound.map(shot => ({ ...shot, visual: shot.visual.padEnd(8000, '景') }))
    expect(() =>
      planClipInputs({ ...base, assets: pictures, shots: long, videoPrompt: '长'.repeat(4000) }),
    ).toThrow(/镜头 1.*12000/)
    expect(() =>
      planClipInputs({
        ...base,
        assets: pictures,
        shots: long,
        splitMode: VideoClipSplitMode.SINGLE,
      }),
    ).toThrow(/整段.*12000.*逐镜头/)
    expect(planClipInputs({ ...base, assets: pictures, shots: long })).toHaveLength(2)
  })
})

describe('智能分组生成计划', () => {
  const imageId = '7306f17c-8387-45aa-9d8b-96e08f0ea738'
  const grouped: ClipPlanInput = {
    ...base,
    splitMode: VideoClipSplitMode.SMART,
    assets: { ...assets, referenceIds: [imageId] },
    shots: ['顾客走进门', '顾客拿起水杯', '顾客轻抿一口', '顾客放下水杯'].map((visual, index) => ({
      startSec: index * 2.5,
      endSec: (index + 1) * 2.5,
      visual,
      caption: '字幕不入画',
      startNewGroup: index === 2,
      resources: [{ name: '顾客', kind: 'person', imageId, fileName: '私有照片.png' }],
    })),
  }

  it('一组一次生成，各组时间从零开始，保留所有时间点和段间衔接，不重演前段', () => {
    const planned = planClipInputs(grouped)
    expect(planned).toMatchObject([
      { shotIndex: 0, shotEndIndex: 1, input: { durationSec: 5 } },
      { shotIndex: 2, shotEndIndex: 3, input: { durationSec: 5 } },
    ])
    const [first, second] = planned.map(segment => segment.input.description)
    expect(first).toContain('0–2.5 秒：顾客走进门')
    expect(first).toContain('2.5–5 秒：顾客拿起水杯')
    expect(first!.match(/人物「顾客」参照图3/g)).toHaveLength(2)
    expect(second).toContain('0–2.5 秒：顾客轻抿一口')
    expect(second).toContain('2.5–5 秒：顾客放下水杯')
    expect(second!.match(/人物「顾客」参照图2/g)).toHaveLength(2)
    expect(second).toContain('不要重演该段动作：「顾客拿起水杯」')
    expect(second).toContain('自然转场')
    expect(second).not.toContain('顾客走进门')
    for (const hidden of [imageId, '私有照片.png', '字幕不入画']) {
      expect(JSON.stringify(planned)).not.toContain(hidden)
    }
  })

  it('首帧模式约束整个第一组，下一组仍收到设定图与参考图', () => {
    const [first, second] = planClipInputs({
      ...grouped,
      guideMode: VideoClipGuideMode.FIRST_FRAME,
    })
    expect(first!.input.firstFrame).toEqual(assets.firstFrame)
    expect(first!.input.references).toBeUndefined()
    expect(first!.input.description).not.toContain('参照图')
    expect(second!.input.references).toEqual([assets.sheet, ...assets.references])
    expect(second!.input.description).toContain('人物「顾客」参照图2')
  })

  it('单镜独立段省略末镜字段，跨场景参考只限上一镜末尾短摘', () => {
    const [first, second] = planClipInputs({
      ...grouped,
      shots: [
        { startSec: 0, endSec: 1.5, visual: '开头' + '动作'.repeat(100) + '停在窗前', caption: '' },
        { startSec: 1.5, endSec: 4.5, visual: '切换为室内场景', caption: '', startNewGroup: true },
      ],
    })
    expect(first).not.toHaveProperty('shotEndIndex')
    expect(second).not.toHaveProperty('shotEndIndex')
    expect(first!.input.durationSec).toBe(2)
    expect(second!.input.durationSec).toBe(3)
    expect(second!.input.description).toContain('停在窗前')
    expect(second!.input.description).toContain('0–3 秒：切换为室内场景')
    expect(second!.input.description).not.toContain('开头动作')
  })

  it('完整组提示词超限时返回分镜范围和手动拆段建议', () => {
    const long = {
      ...grouped,
      videoPrompt: '景'.repeat(4000),
      shots: grouped.shots
        .slice(0, 2)
        .map(shot => ({ ...shot, visual: shot.visual.padEnd(4000, '镜') })),
    }
    expect(() => planClipInputs(long)).toThrow(/镜头 1–2.*12000.*另起一段/)
    long.shots[1]!.startNewGroup = true
    expect(planClipInputs(long)).toHaveLength(2)
  })
})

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

  it('跳过三视图或单镜标记 omitProductSheet 时不注入三视图说明，且参考图编号自动前移', () => {
    const refId = '11111111-1111-4111-8111-111111111111'
    const shots = [
      {
        startSec: 0,
        endSec: 3,
        visual: '车间全景与工程师出镜',
        caption: '车间',
        omitProductSheet: true,
        resources: [{ kind: 'scene' as const, name: '车间', imageId: refId }],
      },
      {
        startSec: 3,
        endSec: 6,
        visual: '主产品特写',
        caption: '产品',
      },
    ]
    const perShot = planClipInputs({
      ...base,
      shots,
      assets: {
        sheet: assets.sheet,
        references: [assets.references[0]!],
        referenceIds: [refId],
      },
    })
    expect(perShot[0]?.input.references).toEqual([assets.references[0]!])
    expect(perShot[0]?.input.description).not.toContain('产品三视图设定图')
    expect(perShot[0]?.input.description).toContain('场景「车间」参照图1')
    expect(perShot[1]?.input.references).toEqual([assets.sheet])
    expect(perShot[1]?.input.description).toContain('图1 是产品三视图设定图')

    const skippedTask = planClipInputs({
      ...base,
      shots,
      assets: {
        references: [assets.references[0]!],
        referenceIds: [refId],
      },
    })
    expect(skippedTask[0]?.input.references).toEqual([assets.references[0]!])
    expect(skippedTask[1]?.input).not.toHaveProperty('references')
    expect(skippedTask[1]?.input.description).not.toContain('产品三视图设定图')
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

describe('planClipInputs 镜头生成能力上限', () => {
  const tight = { maxSegmentSec: 10, maxReferences: 1, maxPromptChars: 40 }

  it('按传入的单段时长上限拦截，并在提示中写明实际上限', () => {
    expect(() =>
      planClipInputs({
        ...base,
        limits: { ...tight, maxPromptChars: 12000 },
        shots: [{ startSec: 0, endSec: 11, visual: '长镜头', caption: '' }],
      }),
    ).toThrow('不超过 10 秒')
  })

  it('按传入的参考图数量上限拦截', () => {
    const ids = ['a', 'b']
    expect(() =>
      planClipInputs({
        ...base,
        limits: { ...tight, maxPromptChars: 12000 },
        shots: [
          {
            startSec: 0,
            endSec: 3,
            visual: 'a b',
            caption: '',
            resources: ids.map(name => ({ name, imageId: name, kind: 'prop' as const })),
          },
        ],
        assets: { referenceIds: ids, references: ids.map(refOf) },
      }),
    ).toThrow('超过 1 张')
  })

  it('按传入的提示词长度上限拦截', () => {
    expect(() =>
      planClipInputs({ ...base, limits: tight, videoPrompt: '长'.repeat(60) }),
    ).toThrow('超过 40 字符上限')
  })

  it('未传上限时按 HappyWan 规划', () => {
    expect(planClipInputs({ ...base, limits: HAPPYWAN_CAPABILITIES })).toEqual(
      planClipInputs(base),
    )
  })
})
