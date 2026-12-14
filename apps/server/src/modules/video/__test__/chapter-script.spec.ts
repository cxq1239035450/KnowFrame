/**
 * @file 长片分章脚本编排测试
 * @description 验证分章写稿的亚秒级时间轴弹性吸附、误输出全片绝对秒数兼容、多语种字幕长度提示、超长外文字幕词边界截断，以及真实模型单章偶发异常时的单章自动补试。
 */
import { OutputLanguage, VIDEO_MAX_CAPTION } from '@knowframe/shared'
import { expandChapters } from '../studio/chapter-script'
import type { NormalizedScriptDraft } from '../studio/script-normalize'

const baseDraft: NormalizedScriptDraft = {
  title: 'Industrial Valve',
  imageDescription: '',
  script: 'Chapter 1: Factory. Chapter 2: Testing. Chapter 3: Delivery.',
  shots: [],
  videoPrompt: 'cinematic industrial documentary',
  negativePrompt: 'watermark',
  publishCopy: null,
  hashtags: [],
  creativeBasis: null,
}

describe('expandChapters', () => {
  it('容忍亚秒级衔接漂移、兼容全片绝对秒数并安全截断超长外文字幕', async () => {
    const longCaption =
      'Precision CNC machined stainless steel ball valve engineered for high pressure chemical pipelines worldwide'
    expect(longCaption.length).toBeGreaterThan(VIDEO_MAX_CAPTION)

    // 60 秒按 20 秒目标均分为 3 章：[0,20], [20,40], [40,60]
    const draftVideoScript = jest
      .fn()
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: {
          shots: [
            { startSec: 0.2, endSec: 8.1, visual: '车间全景推进', caption: longCaption },
            { startSec: 8.3, endSec: 19.8, visual: '机床加工特写', caption: 'Tight tolerance' },
          ],
        },
      })
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        // 第 2 章（20–40 秒）模型误输出了全片绝对秒数
        draft: {
          shots: [
            { startSec: 20, endSec: 30, visual: '气密与耐压测试', caption: '100% pressure tested' },
            { startSec: 30, endSec: 40, visual: '质检记录核对', caption: 'Full QC report' },
          ],
        },
      })
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: {
          shots: [
            { startSec: 0, endSec: 20, visual: '装箱出货', caption: 'Request a spec sheet' },
          ],
        },
      })

    const shots = await expandChapters(
      { draftVideoScript },
      { idempotencyKey: 'job-1', prompt: 'BASE', outputSchema: {}, timeoutMs: 5000 },
      baseDraft,
      60,
      async () => true,
      OutputLanguage.EN,
    )

    expect(draftVideoScript).toHaveBeenCalledTimes(3)
    expect(draftVideoScript.mock.calls[0]![0].prompt).toContain('每镜不超过 12 个词')
    expect(shots).toHaveLength(5)
    expect(shots.map(s => [s.startSec, s.endSec])).toEqual([
      [0, 8.1],
      [8.1, 20],
      [20, 30],
      [30, 40],
      [40, 60],
    ])
    expect(shots[0]!.caption.length).toBeLessThanOrEqual(VIDEO_MAX_CAPTION)
    expect(shots[2]!.startNewGroup).toBe(true)
    expect(shots[4]!.startNewGroup).toBe(true)
  })

  it('非 mock 引擎单章首次输出缺镜时自动对本章补试一次', async () => {
    const draftVideoScript = jest
      .fn()
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: { shots: [{ startSec: 5, endSec: 10, visual: '残缺草稿', caption: '' }] },
      })
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: {
          shots: [
            { startSec: 0, endSec: 10, visual: '开场全景', caption: '第一章首镜' },
            { startSec: 10, endSec: 20, visual: '细节跟拍', caption: '第一章末镜' },
          ],
        },
      })
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: {
          shots: [{ startSec: 0, endSec: 20, visual: '第二章全段', caption: '中段' }],
        },
      })
      .mockResolvedValueOnce({
        engine: 'mastra',
        durationMs: 10,
        draft: {
          shots: [{ startSec: 0, endSec: 20, visual: '第三章全段', caption: '收尾' }],
        },
      })

    const shots = await expandChapters(
      { draftVideoScript },
      { idempotencyKey: 'job-2', prompt: 'BASE', outputSchema: {}, timeoutMs: 5000 },
      baseDraft,
      60,
      async () => true,
      OutputLanguage.ZH_CN,
    )

    expect(draftVideoScript).toHaveBeenCalledTimes(4)
    expect(draftVideoScript.mock.calls[0]![0].prompt).toContain('每镜最多 20 字')
    expect(draftVideoScript.mock.calls[1]![0].idempotencyKey).toBe('job-2-chapter-1-retry')
    expect(shots.at(-1)?.endSec).toBe(60)
  })
})
