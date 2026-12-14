/**
 * @file 素材图版本展示规则测试
 * @description 覆盖版本排序、生成中判断、不能继续优化的各项原因（未完成、参考图已删除、新版本生成中、版本已达上限）、不能采用的原因（已采用、未完成、任务执行中）、可删除条件与修改说明校验。
 */
import {
  VIDEO_MAX_MATERIAL_INSTRUCTION,
  VIDEO_MAX_MATERIAL_VERSIONS,
  type VideoMaterialNeedStatus,
  type VideoMaterialVersion,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  adoptBlockReason,
  canDeleteVersion,
  checkRefineInstruction,
  hasVersionInFlight,
  refineBlockReason,
  sortedVersions,
} from './material-versions'

const version = (
  n: number,
  status: VideoMaterialNeedStatus = 'completed',
  adopted = false,
): VideoMaterialVersion => ({
  id: `0b6f3f5e-1f53-4a47-9b5c-7f0d2c6b9a${String(n).padStart(2, '0')}`,
  needId: '0b6f3f5e-1f53-4a47-9b5c-7f0d2c6b9a99',
  version: n,
  instruction: n === 1 ? null : '更暗',
  status,
  imageUrl: status === 'completed' ? `/v${n}` : null,
  error: null,
  adopted,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const need = (versions: VideoMaterialVersion[], patch = {}) => ({
  status: 'completed' as const,
  imageUrl: '/ref',
  versions,
  ...patch,
})

describe('material-versions', () => {
  it('按版本号排序，识别生成中的版本', () => {
    const items = [version(3, 'queued'), version(1, 'completed', true), version(2)]
    expect(sortedVersions({ versions: items }).map(item => item.version)).toEqual([1, 2, 3])
    expect(hasVersionInFlight({ versions: items })).toBe(true)
    expect(hasVersionInFlight({ versions: [version(1), version(2, 'failed')] })).toBe(false)
  })

  it('不能继续优化的原因', () => {
    expect(refineBlockReason(need([version(1, 'completed', true)]))).toBeUndefined()
    expect(refineBlockReason(need([], { status: 'generating' }))).toContain('生成完成后')
    expect(refineBlockReason(need([version(1)], { imageUrl: null }))).toContain('参考图已删除')
    expect(refineBlockReason(need([version(1), version(2, 'generating')]))).toContain('正在生成')
    const full = Array.from({ length: VIDEO_MAX_MATERIAL_VERSIONS }, (_, i) => version(i + 1))
    expect(refineBlockReason(need(full))).toContain(
      `最多保留 ${VIDEO_MAX_MATERIAL_VERSIONS} 个版本`,
    )
  })

  it('不能采用的原因与可删除条件', () => {
    expect(adoptBlockReason(version(2), false)).toBeUndefined()
    expect(adoptBlockReason(version(2), true)).toContain('任务执行中')
    expect(adoptBlockReason(version(1, 'completed', true), false)).toContain('已是当前采用')
    expect(adoptBlockReason(version(2, 'failed'), false)).toContain('生成完成后')
    expect(canDeleteVersion(version(2))).toBe(true)
    expect(canDeleteVersion(version(2, 'failed'))).toBe(true)
    expect(canDeleteVersion(version(1, 'completed', true))).toBe(false)
    expect(canDeleteVersion(version(2, 'queued'))).toBe(false)
  })

  it('修改说明去除首尾空白，不能为空、过长或含标记', () => {
    expect(checkRefineInstruction(' 背景更暗 ')).toEqual({ ok: true, value: '背景更暗' })
    expect(checkRefineInstruction('  ')).toEqual({ ok: false, error: '请填写修改说明' })
    expect(checkRefineInstruction('字'.repeat(VIDEO_MAX_MATERIAL_INSTRUCTION + 1))).toEqual({
      ok: false,
      error: '修改说明过长',
    })
    expect(checkRefineInstruction('加上[待补充：证书]')).toMatchObject({ ok: false })
  })
})
