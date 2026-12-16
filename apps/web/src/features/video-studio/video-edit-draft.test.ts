/**
 * @file 剪辑草稿存储测试
 * @description 使用内存会话存储验证跨空间、跨任务、跨分组与跨版本隔离，未完成的校对保留，地址和密钥不落盘，以及包装选项（含音乐库曲目）的修改判断。
 */
import { VideoClipSplitMode, type VideoEdit } from '@knowframe/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { editDraftKey, readEditDraft, saveEditDraft, sameEdit } from './video-edit-draft'

const shot = { startSec: 0, endSec: 3, caption: '原稿', visual: '近景' }
const task = {
  id: 'task',
  attempt: 1,
  clipSplitMode: 'per_shot' as const,
  durationSec: 3,
  shots: [shot],
}
const edit: VideoEdit = {
  clipIds: ['1f0256d9-1437-4a99-8239-1c88ed8d5dbc'],
  captionsEnabled: true,
  keepAudio: true,
  captions: [{ startSec: 0, endSec: 3, caption: '自定义字幕' }],
}
const key = editDraftKey('A', task)!
const storage = new Map<string, string>()
beforeEach(() => {
  storage.clear()
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('剪辑草稿', () => {
  it('分组数量和分镜时长相同，分界改变后仍不能恢复上次选材', () => {
    const grouped = (boundary: number) =>
      editDraftKey('A', {
        ...task,
        durationSec: 9,
        clipSplitMode: VideoClipSplitMode.SMART,
        shots: [0, 1, 2].map(i => ({
          ...shot,
          startSec: 3 * i,
          endSec: 3 * i + 3,
          startNewGroup: i === boundary,
        })),
      })
    const draft = { ...edit, clipIds: [...edit.clipIds, ''] }
    expect(saveEditDraft(grouped(1), draft)).toBe(true)
    expect(readEditDraft(grouped(1), 2)).toEqual(draft)
    expect(readEditDraft(grouped(2), 2)).toBeUndefined()
  })
  it('企业、任务、轮次、分镜时长和生成方式均隔离。无企业时不保存', () => {
    expect(saveEditDraft(key, edit)).toBe(true)
    expect(readEditDraft(editDraftKey('A', task), 1)).toEqual(edit)
    for (const other of [
      editDraftKey('B', task),
      editDraftKey('A', { ...task, id: 'other' }),
      editDraftKey('A', { ...task, attempt: 2 }),
      editDraftKey('A', { ...task, shots: [{ ...shot, endSec: 2 }] }),
      editDraftKey('A', { ...task, clipSplitMode: 'single' }),
      editDraftKey('A', { ...task, durationSec: 4 }),
      editDraftKey(undefined, task),
    ])
      expect(readEditDraft(other, 1)).toBeUndefined()
    expect(saveEditDraft(undefined, edit)).toBe(false)
    expect(readEditDraft(key, 2)).toBeUndefined()
  })
  it('存储仅含剪辑数据，重置后不恢复', () => {
    const extra = { ...edit, mediaUrl: '/media?proof=private', token: 'private' }
    saveEditDraft(key, extra)
    expect(storage.get(key)).not.toContain('private')
    expect(readEditDraft(key, 1)).toEqual(edit)
    expect(saveEditDraft(key)).toBe(true)
    expect(readEditDraft(key, 1)).toBeUndefined()
  })
  it('输入临时冲突或部分缺片时仍然保护草稿，损坏的草稿则忽略', () => {
    const pending = {
      ...edit,
      clipIds: [''],
      captions: [{ startSec: 1, endSec: 0, caption: '待校对' }],
    }
    expect(saveEditDraft(key, pending)).toBe(true)
    expect(readEditDraft(key, 1)).toEqual(pending)
    storage.set(key, 'bad-json')
    expect(readEditDraft(key, 1)).toBeUndefined()
    storage.set(key, JSON.stringify({ ...edit, clipIds: ['/media?proof=private'] }))
    expect(readEditDraft(key, 1)).toBeUndefined()
  })
  it('禁用存储时不影响继续在页面剪辑', () => {
    vi.stubGlobal('sessionStorage', undefined)
    expect(saveEditDraft(key, edit)).toBe(false)
    expect(readEditDraft(key, 1)).toBeUndefined()
  })
  it('往返恢复以内容判断修改，不依赖对象引用', () => {
    expect(sameEdit(edit, structuredClone(edit))).toBe(true)
    for (const change of [
      { keepAudio: false },
      { captionsEnabled: false },
      { clipIds: [''] },
      { captions: [] },
      { captions: [{ startSec: 0, endSec: 3, caption: '新稿' }] },
      { captions: [{ startSec: 0, endSec: 2, caption: '自定义字幕' }] },
      { finish: { titleCard: true } },
      { finish: { music: true } },
      { finish: { narration: true } },
    ])
      expect(sameEdit(edit, { ...edit, ...change })).toBe(false)
    expect(sameEdit(edit, { ...edit, finish: { titleCard: false } })).toBe(true)
    const track = '2f0256d9-1437-4a99-8239-1c88ed8d5dbc'
    const generated = { ...edit, finish: { music: true } }
    expect(sameEdit(generated, { ...edit, finish: { music: true, musicAssetId: track } })).toBe(
      false,
    )
    expect(
      sameEdit(
        { ...edit, finish: { music: true, musicAssetId: track } },
        { ...edit, finish: { music: true, musicAssetId: track } },
      ),
    ).toBe(true)
  })
})
