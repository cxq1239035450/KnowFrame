/**
 * @file 视频定向优化测试
 * @description 验证逐镜修改范围、手动拆段保留与分组变化时剪辑失效。覆盖越界拒绝、原稿保留和离线 Agent 的实际草稿格式。
 */
import {
  VIDEO_MAX_CAPTION,
  applyDirection,
  readDirection,
  VIDEO_MAX_SHOT_VISUAL,
  type VideoRevisionRequest,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { ScriptDraftError } from '../studio/script-normalize'
import { applyTargetedRevision, buildTargetedRevision } from '../studio/targeted-revision'

const row = {
  attempt: 4,
  title: '控制阀',
  script: '阀体全景，接着展示铭牌，最后交代连接方式。',
  outputLanguage: 'zh-CN',
  publishCopy: '查阅产品参数',
  shots: [
    { startSec: 0, endSec: 2, caption: '控制阀', visual: '全景固定' },
    { startSec: 2, endSec: 5, caption: '铭牌', visual: '俯拍局部' },
    { startSec: 5, endSec: 8, caption: '法兰连接', visual: '拉远' },
  ],
  durationSec: 8,
  aspectRatio: '9:16',
  videoPrompt: 'Vertical video of the valve',
  negativePrompt: 'no motion blur',
  imageKey: 'private/product.png',
  scriptReviewScorecard: {
    summary: '未选中的其他意见',
  } as VideoGenerationEntity['scriptReviewScorecard'],
} as VideoGenerationEntity

const script: VideoRevisionRequest = {
  attempt: 4,
  target: 'script',
  reviewedAt: '2026-12-12T17:02:11.023Z',
  shotNumbers: [2],
  revisionNote: '第二段说清铭牌有哪些信息',
}
const camera: VideoRevisionRequest = { ...script, target: 'camera', revisionNote: '微距缓推' }
const captions = {
  title: null,
  script: '阀体全景，接着展示铭牌的型号信息，最后交代连接方式。',
  publishCopy: '点击查阅选型参数',
  captions: { S2: '  核对铭牌型号  ' },
}
const visuals = {
  videoPrompt: 'Vertical valve inspection, realistic finish',
  negativePrompt: 'on-screen text, subtitles, captions, watermark, motion blur',
  visuals: { S2: '微距缓推到铭牌，停顿一秒' },
}

describe('定向优化', () => {
  it('定向运镜保留全局设定与上游引导', () => {
    const fixed = { 光线与色彩: '冷白' }
    const saved = {
      ...row,
      videoPrompt: applyDirection(row.videoPrompt!, fixed),
      shots: row.shots.map((shot, i) => (i === 1 ? { ...shot, entryGuide: 'tail' } : shot)),
    }
    const result = applyTargetedRevision(saved, camera, visuals)
    expect(readDirection(result.videoPrompt!)).toEqual(fixed)
    expect(result.shots[1]?.entryGuide).toBe('tail')
  })
  it('定向优化保留手动分组，只有分组边界变化时重置剪辑', () => {
    const grouped = {
      ...row,
      clipSplitMode: 'smart' as const,
      edit: { clipIds: ['old'], keepAudio: false, captionsEnabled: true, captions: [] },
    }
    const manual = {
      ...grouped,
      shots: grouped.shots.map((shot, i) => (i === 1 ? { ...shot, startNewGroup: true } : shot)),
    }
    expect(buildTargetedRevision(manual, camera).prompt).toContain('"startNewGroup":true')
    const revised = applyTargetedRevision(manual, camera, visuals)
    expect(revised.shots[1]?.startNewGroup).toBe(true)
    expect(revised).not.toHaveProperty('edit')
    expect(applyTargetedRevision(manual, script, captions).shots[1]?.startNewGroup).toBe(true)
    const expanded = applyTargetedRevision(grouped, camera, {
      ...visuals,
      visuals: { S2: '景'.repeat(VIDEO_MAX_SHOT_VISUAL) },
    })
    expect(expanded.edit).toBeNull()
  })
  it('剧本及运镜优化保留分镜资源，提示词只包含名称与类别', () => {
    const item = {
      kind: 'prop' as const,
      name: '铭牌',
      imageId: '11111111-1111-4111-8111-111111111111',
      fileName: '采购清单.jpg',
    }
    const bound = { ...row, shots: row.shots.map(shot => ({ ...shot, resources: [item] })) }
    const one = {
      ...row,
      shots: row.shots.map((shot, i) =>
        i === 0 ? { ...shot, visual: '铭牌全景', resources: [item] } : shot,
      ),
    }
    expect(applyTargetedRevision(one, camera, visuals).shots.map(s => s.resources)).toEqual([
      [item],
      [item],
      undefined,
    ])
    const { prompt } = buildTargetedRevision(bound, camera)
    expect(prompt).toContain('"name":"铭牌"')
    expect(prompt).not.toContain(item.imageId)
    expect(prompt).not.toContain(item.fileName)
    expect(applyTargetedRevision(bound, camera, visuals).shots[1]?.resources).toEqual([item])
    expect(applyTargetedRevision(bound, script, captions).shots[1]?.resources).toEqual([item])
  })
  it('全部沿用原稿或逐字重述原稿都不算优化成功', () => {
    const noChanges = '未产生修改，已保留原稿，请调整意见'
    const unchanged = { title: null, script: null, publishCopy: null, captions: { S2: null } }
    expect(() => applyTargetedRevision(row, script, unchanged)).toThrow(noChanges)
    expect(() =>
      applyTargetedRevision(row, camera, {
        videoPrompt: row.videoPrompt,
        negativePrompt: row.negativePrompt,
        visuals: { S2: '  俯拍局部  ' },
      }),
    ).toThrow(noChanges)
    expect(applyTargetedRevision(row, script, { ...unchanged, publishCopy: '新文案' })).toEqual({
      publishCopy: '新文案',
      shots: row.shots,
    })
  })

  it('仅发送当前版本、选中意见和允许操作的镜头编号，不附带私有路径或整份审核', () => {
    const { prompt, outputSchema } = buildTargetedRevision(row, camera)
    expect(prompt).toContain(camera.revisionNote)
    expect(prompt).toContain('沿用原有资源名称')
    expect(prompt).toContain('不重复全片动作顺序或总时长')
    expect(prompt).toContain(row.videoPrompt)
    expect(prompt).toContain('不得')
    expect(prompt).toContain('实拍证明')
    expect(prompt).toContain('on-screen text')
    expect(prompt).not.toContain('private/product.png')
    expect(prompt).not.toContain('未选中的其他意见')
    expect(outputSchema).toMatchObject({
      required: ['videoPrompt', 'negativePrompt', 'visuals'],
      additionalProperties: false,
      properties: { visuals: { required: ['S2'], additionalProperties: false } },
    })
    expect(buildTargetedRevision(row, script).outputSchema).toMatchObject({
      required: ['title', 'script', 'publishCopy', 'captions'],
      additionalProperties: false,
      properties: { captions: { required: ['S2'], additionalProperties: false } },
    })
  })

  it('剧本优化只替换指定字幕和允许的文案字段，保留镜头轨迹、时间、标题和正负提示词', () => {
    const patch = applyTargetedRevision(row, script, captions)
    expect(patch).toEqual({
      script: captions.script,
      publishCopy: captions.publishCopy,
      shots: [row.shots[0], { ...row.shots[1], caption: '核对铭牌型号' }, row.shots[2]],
    })
    expect(row.shots[1]?.caption).toBe('铭牌')
  })

  it('运镜优化保留未选镜头及选中镜头的原字幕，允许某些建议维持原文', () => {
    const patch = applyTargetedRevision(
      row,
      { ...camera, shotNumbers: [3, 2] },
      {
        ...visuals,
        visuals: { S2: visuals.visuals.S2, S3: null },
      },
    )
    expect(patch).toEqual({
      videoPrompt: visuals.videoPrompt,
      negativePrompt: visuals.negativePrompt,
      shots: [row.shots[0], { ...row.shots[1], visual: visuals.visuals.S2 }, row.shots[2]],
    })
    expect(row.shots[1]?.visual).toBe('俯拍局部')
  })

  it.each([
    { shotNumbers: [0] },
    { shotNumbers: [4] },
    { shotNumbers: [2, 2] },
    { revisionNote: '  ' },
    { reviewedAt: '' },
  ])('拒绝无效请求，不对错误镜头执行修改 %j', invalid => {
    const request = { ...script, ...invalid }
    expect(() => buildTargetedRevision(row, request)).toThrow(ScriptDraftError)
    expect(() => applyTargetedRevision(row, request, captions)).toThrow(ScriptDraftError)
  })

  it.each([
    { ...captions, videoPrompt: 'new' },
    { ...captions, shots: [] },
    { ...captions, captions: { S1: '未授权', S2: '字幕' } },
    { ...captions, captions: { S2: '长'.repeat(VIDEO_MAX_CAPTION + 1) } },
    { ...captions, captions: {} },
    { ...captions, publishCopy: undefined },
    { ...captions, title: '   ' },
  ])('拒绝缺失、越权或超限的剧本修改 %#', draft => {
    expect(() => applyTargetedRevision(row, script, draft)).toThrow(ScriptDraftError)
  })

  it.each([
    { ...visuals, script: '新剧本' },
    { ...visuals, publishCopy: null },
    { ...visuals, captions: {} },
    { ...visuals, visuals: { S2: '长'.repeat(VIDEO_MAX_SHOT_VISUAL + 1) } },
    { ...visuals, visuals: { S1: '更换镜头' } },
    { ...visuals, visuals: { S2: { startSec: 1 } } },
  ])('拒绝缺失、越权或超限的运镜修改 %#', draft => {
    expect(() => applyTargetedRevision(row, camera, draft)).toThrow(ScriptDraftError)
  })

  it.each([script, camera])('离线 Agent 仅调整所选镜头并返回稳定的 $target 结果', async request => {
    const agent = new MockAgentAdapter()
    const input = {
      ...buildTargetedRevision(row, request),
      idempotencyKey: 'draft',
      timeoutMs: 1000,
    }
    const { draft } = await agent.draftVideoScript(input)
    expect((await agent.draftVideoScript(input)).draft).toEqual(draft)
    const patch = applyTargetedRevision(row, request, draft)
    const key = request.target === 'script' ? 'caption' : 'visual'
    expect(patch).toEqual({
      shots: [
        row.shots[0],
        { ...row.shots[1], [key]: expect.stringContaining('S2') },
        row.shots[2],
      ],
    })
  })
})
