/**
 * @file 脚本表单草稿测试
 * @description 验证同企业恢复、无效配置保护、图片不持久化与会话存储禁用时的降级。
 */
import { VideoContentDirection } from '@knowframe/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearGenerationDraft,
  loadGenerationDraft,
  saveGenerationDraft,
  type GenerationDraft,
} from './generation-draft'
import { INITIAL_GENERATION_VALUES } from './generation-form'

const A = '00000000-0000-4000-8000-000000000001'
const B = '00000000-0000-4000-8000-000000000002'
const draft: GenerationDraft = {
  hadImage: true,
  manual: ['durationSec'],
  values: { ...INITIAL_GENERATION_VALUES, mode: 'free', inputText: '我的草稿', durationSec: 30 },
}
let data: string | null
beforeEach(() => {
  data = null
  vi.stubGlobal('sessionStorage', {
    getItem: () => data,
    setItem: (_key: string, value: string) => {
      data = value
    },
    removeItem: () => {
      data = null
    },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('创作会话草稿', () => {
  it('恢复当前企业的创作参数、手动字段与待选图标记，不保存文件或其他数据', () => {
    const values = { ...draft.values, image: 'blob:local-only', extra: 'SECRET' }
    expect(saveGenerationDraft(A, { ...draft, values })).toBe(true)
    expect(data).not.toContain('blob:')
    expect(data).not.toContain('SECRET')
    expect(loadGenerationDraft(A)).toMatchObject(draft)
    expect(loadGenerationDraft(B)).toBeUndefined()
    clearGenerationDraft()
    expect(loadGenerationDraft(A)).toBeUndefined()
  })
  it('企业 ID 始终由当前工作空间决定', () => {
    saveGenerationDraft(A, { ...draft, values: { ...draft.values, enterpriseProfileId: B } })
    expect(loadGenerationDraft(A)?.values.enterpriseProfileId).toBe(A)
  })
  it('忽略损坏、非法或方向与预设不符的草稿', () => {
    data = 'invalid JSON'
    expect(loadGenerationDraft(A)).toBeUndefined()
    expect(
      saveGenerationDraft(A, { ...draft, values: { ...draft.values, durationSec: 1801 } }),
    ).toBe(false)
    saveGenerationDraft(A, {
      ...draft,
      values: { ...draft.values, contentDirection: VideoContentDirection.COMPANY },
    })
    expect(loadGenerationDraft(A)).toBeUndefined()
  })
  it('存储不可用时不影响继续创作', () => {
    vi.stubGlobal('sessionStorage', undefined)
    expect(saveGenerationDraft(A, draft)).toBe(false)
    expect(loadGenerationDraft(A)).toBeUndefined()
    expect(() => clearGenerationDraft()).not.toThrow()
  })
})
