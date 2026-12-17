/**
 * @file 审核素材建议转换测试
 * @description 验证转为素材需求草稿时排除需实拍镜头与提到实拍的建议、未指定分镜时留空目标镜头、名称去重与截断、用途和提示词去掉待补充标记并截断、遵守条数上限，以及追加到编辑区时与未保存行再次去重。
 */
import {
  VIDEO_LIVE_FOOTAGE_MARK,
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_MATERIAL_PROMPT,
  VIDEO_MAX_MATERIAL_PURPOSE,
  VIDEO_MAX_REFERENCE_NAME,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  appendNeedDrafts,
  conversionSummary,
  isLiveFootageSuggestion,
  suggestionsToNeedDrafts,
  uniqueNeedName,
} from './material-suggestions'
import type { ScriptSuggestion } from './script-review'

const shots = [
  { visual: '城市夜景' },
  { visual: `${VIDEO_LIVE_FOOTAGE_MARK} 车间` },
  { visual: '产品特写' },
]
const item = (patch: Partial<ScriptSuggestion>): ScriptSuggestion => ({
  key: 'issue-0',
  group: 'materials',
  label: '素材 · 第 1 镜（0s–3s）',
  detail: '补充夜景参考图',
  shotNumbers: [1],
  ...patch,
})
let seq = 0
const key = (): string => `k${++seq}`

describe('审核素材建议转为素材需求', () => {
  it('目标镜头全部需实拍或正文提到实拍时只能上传', () => {
    expect(isLiveFootageSuggestion(item({ shotNumbers: [2] }), shots)).toBe(true)
    expect(isLiveFootageSuggestion(item({ shotNumbers: [1, 2] }), shots)).toBe(false)
    expect(isLiveFootageSuggestion(item({ detail: '缺少实拍画面' }), shots)).toBe(true)
    const result = suggestionsToNeedDrafts([item({ shotNumbers: [2] })], shots, [], 0, key)
    expect(result.rows).toEqual([])
    expect(result.liveOnly).toHaveLength(1)
    expect(conversionSummary(result)).toContain('涉及实拍')
  })

  it('混合镜头只保留可用 AI 图的镜头，序号从 0 开始', () => {
    const { rows } = suggestionsToNeedDrafts([item({ shotNumbers: [3, 1, 2] })], shots, [], 0, key)
    expect(rows[0]).toMatchObject({
      shotIndexes: [0, 2],
      purpose: '素材 · 第 1 镜（0s–3s）',
      prompt: '补充夜景参考图',
      name: '素材 镜头1、3',
    })
  })

  it('未指定分镜时目标镜头留空，由用户选择', () => {
    const result = suggestionsToNeedDrafts([item({ shotNumbers: [] })], shots, [], 0, key)
    expect(result.rows[0]?.shotIndexes).toEqual([])
    expect(result.rows[0]?.name).toBe('素材')
    expect(conversionSummary(result)).toContain('选择目标镜头')
  })

  it('名称与已有项和本次其他项不重复，超长时截断并保留序号', () => {
    const result = suggestionsToNeedDrafts(
      [item({}), item({ detail: '另一张' })],
      shots,
      ['素材 镜头1'],
      1,
      key,
    )
    expect(result.rows.map(row => row.name)).toEqual(['素材 镜头1-2', '素材 镜头1-3'])
    const long = '名'.repeat(VIDEO_MAX_REFERENCE_NAME + 5)
    const name = uniqueNeedName(long, new Set([long.slice(0, VIDEO_MAX_REFERENCE_NAME)]))
    expect(name.length).toBeLessThanOrEqual(VIDEO_MAX_REFERENCE_NAME)
    expect(name.endsWith('-2')).toBe(true)
  })

  it('用途与提示词去掉待补充标记并截断', () => {
    const { rows } = suggestionsToNeedDrafts(
      [
        item({
          label: `素材${'长'.repeat(VIDEO_MAX_MATERIAL_PURPOSE)}`,
          detail: `画面[待补充：证书编号]${'字'.repeat(VIDEO_MAX_MATERIAL_PROMPT)}`,
        }),
      ],
      shots,
      [],
      0,
      key,
    )
    const row = rows[0]
    expect(row?.purpose.length).toBeLessThanOrEqual(VIDEO_MAX_MATERIAL_PURPOSE)
    expect(row?.prompt.length).toBeLessThanOrEqual(VIDEO_MAX_MATERIAL_PROMPT)
    expect(row?.prompt).not.toContain('[待补充')
  })

  it('遵守素材需求条数上限，超出的建议单独返回', () => {
    const many = Array.from({ length: 3 }, (_, i) => item({ detail: `建议${i}` }))
    const result = suggestionsToNeedDrafts(many, shots, [], VIDEO_MAX_MATERIAL_NEEDS - 1, key)
    expect(result.rows).toHaveLength(1)
    expect(result.overLimit).toHaveLength(2)
    expect(conversionSummary(result)).toContain('上限')
    const full = suggestionsToNeedDrafts(many, shots, [], VIDEO_MAX_MATERIAL_NEEDS, key)
    expect(full.rows).toEqual([])
  })

  it('追加到编辑区时与未保存的行再次去重并按上限截断', () => {
    const existing = [{ key: 'a', shotIndexes: [0], purpose: 'p', prompt: 'q', name: '素材' }]
    const drafts = [{ key: 'b', shotIndexes: [], purpose: 'p', prompt: 'q', name: '素材' }]
    const next = appendNeedDrafts(existing, drafts, 0)
    expect(next.rows.map(row => row.name)).toEqual(['素材', '素材-2'])
    expect(next).toMatchObject({ added: 1, dropped: 0 })
    expect(appendNeedDrafts(existing, drafts, VIDEO_MAX_MATERIAL_NEEDS - 1)).toMatchObject({
      added: 0,
      dropped: 1,
    })
  })
})
