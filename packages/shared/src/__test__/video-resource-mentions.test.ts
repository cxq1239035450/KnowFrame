/**
 * @file 分镜命名资源契约测试
 * @description 覆盖文件绑定、字符上限、重名冲突与多字节文本的匹配边界。
 */
import { describe, expect, it } from 'vitest'
import {
  findVideoResourceMentions,
  syncShotResources,
  RenderVideoRequestSchema,
  VideoShotResourcesSchema,
  type VideoShotResource,
} from '../index'

const keyboard: VideoShotResource = {
  name: '键盘',
  kind: 'prop',
  imageId: '12345678-1234-4000-8000-000000000001',
  fileName: '键盘.jpg',
}
const mechanical = { ...keyboard, name: '机械键盘' }

describe('分镜资源', () => {
  it('接受旧分镜及 8000 字带图片绑定的分镜，拒绝越限正文', () => {
    const shot = { startSec: 0, endSec: 5, caption: '字幕', visual: '键盘' }
    expect(RenderVideoRequestSchema.parse({ shots: [shot] }).shots).toEqual([shot])
    const full = { ...shot, visual: '键盘'.repeat(4000), resources: [keyboard] }
    expect(RenderVideoRequestSchema.parse({ shots: [full] }).shots).toEqual([full])
    expect(
      RenderVideoRequestSchema.safeParse({ shots: [{ ...full, visual: full.visual + 'x' }] })
        .success,
    ).toBe(false)
  })
  it('不接受额外路径、同名资源、伪造类型和无效图片编号', () => {
    for (const patch of [
      { name: '  ' },
      { name: 'a\nb' },
      { fileName: '../a.jpg' },
      { fileName: 'C:\\a.png' },
      { kind: 'music' },
      { imageId: 'demo' },
      { imageUrl: 'file:///a' },
    ]) {
      expect(VideoShotResourcesSchema.safeParse([{ ...keyboard, ...patch }]).success).toBe(false)
    }
    expect(VideoShotResourcesSchema.safeParse([keyboard, keyboard]).success).toBe(false)
    expect(
      VideoShotResourcesSchema.safeParse(
        Array.from({ length: 25 }, (_, i) => ({ ...keyboard, name: String(i) })),
      ).success,
    ).toBe(false)
  })
  it('同一任务最多关联二十四个名称，同名文件和类型必须一致', () => {
    const shot = (item: VideoShotResource, i: number) => ({
      startSec: i,
      endSec: i + 1,
      visual: item.name,
      caption: '',
      resources: [item],
    })
    const accept = (...items: VideoShotResource[]) =>
      RenderVideoRequestSchema.safeParse({ shots: items.map(shot) }).success
    expect(accept(keyboard, keyboard)).toBe(true)
    expect(accept(keyboard, { ...keyboard, kind: 'scene' })).toBe(false)
    expect(accept(keyboard, { ...keyboard, imageId: '22222222-2222-4222-8222-222222222222' })).toBe(
      false,
    )
    expect(
      accept(...Array.from({ length: 25 }, (_, i) => ({ ...keyboard, name: String(i) }))),
    ).toBe(false)
  })
  it('改写正文时只同步命中的文件，保留待插入的名称', () => {
    const original = [{ visual: '测试', resources: [keyboard, mechanical] }, { visual: '机械键盘' }]
    const synced = syncShotResources(original)
    expect(synced).toEqual([
      { visual: '测试', resources: [keyboard] },
      { visual: '机械键盘', resources: [mechanical] },
    ])
    expect(original[0]?.resources).toEqual([keyboard, mechanical])
  })
  it('同起点取长词，支持重复、换行和有正则含义的名字，不破坏光标偏移', () => {
    const a = { ...keyboard, name: '机械' },
      b = { ...keyboard, name: '[a]+.' }
    const text = '📷机械键盘\n键盘[a]+.机械键盘'
    const hits = findVideoResourceMentions(text, [a, keyboard, mechanical, b])
    expect(hits.map(x => text.slice(x.from, x.to))).toEqual([
      '机械键盘',
      '键盘',
      '[a]+.',
      '机械键盘',
    ])
    expect(hits[0]).toEqual({ from: 2, to: 6, resource: mechanical })
    expect(findVideoResourceMentions(text, [])).toEqual([])
  })
})
