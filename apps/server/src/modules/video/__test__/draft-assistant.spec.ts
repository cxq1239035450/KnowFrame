/**
 * @file 创作助手草稿视图测试
 * @description 验证图片别名替换（输出不含图片 id 与文件名）、按编号挑选镜头与缺失编号、图片被哪些镜头使用、提示词草稿摘要的分级截断、镜头计划汇总的新生成与复用秒数，以及别名只解析本任务的普通参考图（首帧图、三视图与其他任务的图片都拒绝）。
 */
import {
  VideoClipPlanAction,
  VideoReferenceOrigin,
  VideoReferenceRole,
  type VideoShot,
} from '@knowframe/shared'
import {
  draftSummaryLines,
  imageAliasMap,
  pickShots,
  shotsByAlias,
  summarizeClipPlan,
} from '../studio/draft-assistant'
import { VideoDraftAssistantService } from '../studio/video-draft-assistant.service'

const GENERATION_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_ID = '22222222-2222-4222-8222-222222222222'
const IMG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const IMG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const IMG_F = 'ffffffff-ffff-4fff-8fff-ffffffffffff'

const rows = [
  {
    id: IMG_A,
    role: VideoReferenceRole.REFERENCE,
    origin: VideoReferenceOrigin.UPLOAD,
    seq: 1,
    name: '产品正面',
  },
  {
    id: IMG_B,
    role: VideoReferenceRole.REFERENCE,
    origin: VideoReferenceOrigin.AI_GENERATED,
    seq: 2,
    name: '场景',
  },
  { id: IMG_F, role: VideoReferenceRole.FIRST_FRAME, origin: null, seq: 3, name: null },
]

const shot = (index: number, imageIds: string[] = []): VideoShot =>
  ({
    startSec: index * 3,
    endSec: index * 3 + 3,
    visual: `画面 ${index + 1}`,
    caption: `Caption ${index + 1}`,
    resources: imageIds.map(imageId => ({
      kind: 'prop',
      name: '道具',
      imageId,
      fileName: '现场照片.png',
    })),
  }) as VideoShot

describe('draft-assistant', () => {
  const aliases = imageAliasMap(rows)

  it('图片 id 换成别名，输出不含 id 与文件名', () => {
    expect([...aliases.values()]).toEqual(['R1', 'M2', 'F'])
    const shots = [shot(0, [IMG_A]), shot(1, [IMG_B, '99999999-9999-4999-8999-999999999999'])]
    const { shots: picked, missing } = pickShots(shots, aliases, 20, [2, 7, 2])
    expect(missing).toEqual([7])
    expect(picked).toEqual([
      expect.objectContaining({
        number: 2,
        images: [
          { alias: 'M2', name: '道具', kind: 'prop' },
          { alias: null, name: '道具', kind: 'prop' },
        ],
      }),
    ])
    const text = JSON.stringify(picked) + draftSummaryLines(shots, aliases).join('\n')
    expect(text).not.toContain(IMG_A)
    expect(text).not.toContain(IMG_B)
    expect(text).not.toContain('现场照片.png')
    expect(shotsByAlias([shot(0, [IMG_A, IMG_A]), shot(1, [IMG_A])], aliases).get('R1')).toEqual([
      1, 2,
    ])
  })

  it('草稿摘要超出上限时只列时间，再往后只给数量', () => {
    const shots = Array.from({ length: 6 }, (_, index) => shot(index))
    const lines = draftSummaryLines(shots, aliases, 2, 4)
    expect(lines[0]).toBe('- S1 0–3s｜画面：画面 1｜字幕：Caption 1｜配图：无')
    expect(lines[2]).toBe('- 以下镜头只列时间：S3 6–9s，S4 9–12s')
    expect(lines[3]).toContain('另有 2 镜未列出')
    expect(draftSummaryLines([], aliases)).toEqual(['- 还没有分镜'])
  })

  it('镜头计划汇总新生成、复用与失败段', () => {
    const plan = summarizeClipPlan({
      maxNewSeconds: 30,
      items: [
        {
          shotIndex: 0,
          shotEndIndex: 1,
          durationSec: 5,
          action: VideoClipPlanAction.CREATE,
          clipId: null,
        },
        { shotIndex: 2, durationSec: 4, action: VideoClipPlanAction.REUSE, clipId: IMG_A },
        { shotIndex: 3, durationSec: 3, action: VideoClipPlanAction.REDO, clipId: IMG_B },
        { shotIndex: 4, durationSec: 2, action: VideoClipPlanAction.FAILED, clipId: IMG_F },
      ],
    })
    expect(plan).toMatchObject({
      segments: 4,
      totalSeconds: 14,
      newSegments: 2,
      newSeconds: 8,
      reusedSegments: 1,
      reusedSeconds: 4,
      failedSegments: 1,
      maxNewSeconds: 30,
    })
    expect(plan.items.map(item => item.shots)).toEqual(['S1–S2', 'S3', 'S4', 'S5'])
    expect(JSON.stringify(plan)).not.toContain(IMG_A)
  })
})

describe('VideoDraftAssistantService.resolveImageAlias', () => {
  const stored = [
    { ...rows[0]!, generationId: GENERATION_ID },
    { ...rows[1]!, generationId: GENERATION_ID },
    { ...rows[2]!, generationId: GENERATION_ID },
    { ...rows[0]!, id: '33333333-3333-4333-8333-333333333333', seq: 9, generationId: OTHER_ID },
  ]
  const repo = {
    findOne: jest.fn(
      async ({ where }: { where: Record<string, unknown> }) =>
        stored.find(row =>
          Object.entries(where).every(
            ([key, value]) => (row as Record<string, unknown>)[key] === value,
          ),
        ) ?? null,
    ),
  }
  const service = new VideoDraftAssistantService(
    repo as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  )

  it('只解析本任务的普通参考图', async () => {
    await expect(service.resolveImageAlias(GENERATION_ID, '@r1')).resolves.toEqual({
      ok: true,
      alias: 'R1',
      imageId: IMG_A,
      name: '产品正面',
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'M2')).resolves.toMatchObject({
      ok: true,
      imageId: IMG_B,
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'R2')).resolves.toMatchObject({
      ok: false,
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'R9')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('本任务没有图片'),
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'F')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('首帧图'),
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'V')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('三视图'),
    })
    await expect(service.resolveImageAlias(GENERATION_ID, 'X1')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('格式不对'),
    })
  })
})
