/**
 * @file 素材拓展展示规则测试
 * @description 覆盖轮询条件与素材图是否正在生成（含继续优化中的版本）、需实拍镜头不可选、编辑行与保存请求的转换与校验（需实拍目标、标记、重名、空字段、条数上限）、剩余可生成张数，以及识别新完成的需求。
 */
import {
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoMaterialNeed,
  type VideoMaterialNeedSet,
  VideoMaterialNeedStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildSaveRequest,
  editableSignature,
  materialJobsRunning,
  materialShotOptions,
  type MaterialNeedRow,
  needRowsChanged,
  newlyCompleted,
  remainingMaterialSlots,
  shouldPollMaterialNeeds,
  singleMaterialRetryBlock,
  toNeedRows,
} from './material-needs'

const GENERATION = '0b6f3f5e-1f53-4a47-9b5c-7f0d2c6b9a10'
const id = (n: number): string => `0b6f3f5e-1f53-4a47-9b5c-7f0d2c6b9a${String(n).padStart(2, '0')}`

const need = (n: number, status: VideoMaterialNeedStatus): VideoMaterialNeed => ({
  id: id(n),
  generationId: GENERATION,
  shotIndexes: [0],
  purpose: '氛围',
  prompt: '城市夜景',
  name: `素材${n}`,
  origin: 'agent',
  status,
  imageId: null,
  imageUrl: null,
  error: null,
  note: null,
  attempt: 0,
  versions: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: `2026-01-01T00:00:0${n}.000Z`,
})

const set = (items: VideoMaterialNeed[], proposing = false): VideoMaterialNeedSet => ({
  generationId: GENERATION,
  items,
  proposing,
  proposalError: null,
})

const SHOTS = [{ visual: '城市夜景' }, { visual: '【需实拍素材】车间' }]
const row = (patch: Partial<MaterialNeedRow> = {}): MaterialNeedRow => ({
  key: 'k',
  shotIndexes: [0],
  purpose: '夜景氛围',
  prompt: '城市夜景，暖色灯光',
  name: '夜景',
  ...patch,
})

describe('material-needs', () => {
  it('分析中或有项排队、生成时轮询', () => {
    expect(shouldPollMaterialNeeds(undefined)).toBe(false)
    expect(shouldPollMaterialNeeds(set([need(1, 'draft')]))).toBe(false)
    expect(shouldPollMaterialNeeds(set([], true))).toBe(true)
    expect(shouldPollMaterialNeeds(set([need(1, 'generating')]))).toBe(true)
    const refining = {
      ...need(2, 'completed'),
      versions: [
        {
          id: id(9),
          needId: id(2),
          version: 2,
          instruction: '更暗',
          status: 'queued' as const,
          imageUrl: null,
          error: null,
          adopted: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    }
    expect(shouldPollMaterialNeeds(set([refining]))).toBe(true)
    expect(materialJobsRunning(set([refining]))).toBe(true)
    expect(materialJobsRunning(set([need(1, 'queued')]))).toBe(true)
    expect(materialJobsRunning(set([], true))).toBe(false)
    expect(materialJobsRunning(set([need(1, 'completed'), need(2, 'failed')]))).toBe(false)
    expect(materialJobsRunning(undefined)).toBe(false)
  })

  it('需实拍的镜头不可选为目标', () => {
    expect(materialShotOptions(SHOTS)).toEqual([
      { value: 0, label: '镜头 1', disabled: false },
      { value: 1, label: '镜头 2（需实拍）', disabled: true },
    ])
  })

  it('只有待确认与失败项进入编辑区，未改动时不算修改', () => {
    const current = set([need(1, 'draft'), need(2, 'completed'), need(3, 'failed')])
    const rows = toNeedRows(current)
    expect(rows.map(item => item.id)).toEqual([id(1), id(3)])
    expect(needRowsChanged(rows, current)).toBe(false)
    expect(needRowsChanged([{ ...rows[0]!, name: '改名' }, rows[1]!], current)).toBe(true)
    expect(editableSignature(current)).toContain(id(3))
    expect(editableSignature(current)).not.toContain(id(2))
  })

  it('保存前校验需实拍目标、标记、重名、空字段与条数', () => {
    expect(buildSaveRequest([row({ shotIndexes: [1, 0] })], SHOTS, 0)).toEqual({
      ok: false,
      error: '“夜景”的镜头 2 不存在或需实拍，不能使用 AI 图',
    })
    expect(buildSaveRequest([row({ shotIndexes: [] })], SHOTS, 0)).toMatchObject({ ok: false })
    expect(buildSaveRequest([row({ prompt: '展示[待补充：证书]' })], SHOTS, 0)).toEqual({
      ok: false,
      error: '“夜景”的提示词：不能包含【需实拍素材】或[待补充：…]标记',
    })
    expect(buildSaveRequest([row({ purpose: '' })], SHOTS, 0)).toEqual({
      ok: false,
      error: '“夜景”的用途：不能为空',
    })
    expect(buildSaveRequest([row(), row({ key: 'b' })], SHOTS, 0)).toMatchObject({ ok: false })
    expect(buildSaveRequest([row()], SHOTS, VIDEO_MAX_MATERIAL_NEEDS)).toMatchObject({ ok: false })
    expect(buildSaveRequest([row({ id: id(1) })], SHOTS, 0)).toEqual({
      ok: true,
      value: {
        items: [
          {
            id: id(1),
            shotIndexes: [0],
            purpose: '夜景氛围',
            prompt: '城市夜景，暖色灯光',
            name: '夜景',
          },
        ],
      },
    })
  })

  it('剩余可生成张数扣除已有参考图与排队中的项', () => {
    const current = set([need(1, 'queued'), need(2, 'draft')])
    expect(remainingMaterialSlots(3, current)).toBe(VIDEO_MAX_REFERENCE_IMAGES - 4)
    expect(remainingMaterialSlots(VIDEO_MAX_REFERENCE_IMAGES, current)).toBe(0)
  })

  it('识别从生成中变为完成的需求', () => {
    const before = set([need(1, 'generating'), need(2, 'draft')])
    const after = set([need(1, 'completed'), need(2, 'completed')])
    expect(newlyCompleted(before, after)).toEqual([id(1)])
    expect(newlyCompleted(undefined, after)).toEqual([])
  })

  it('单张失败素材重试校验任务锁定、参考图余量与需实拍目标镜头', () => {
    const failed = need(1, 'failed')
    const current = set([failed])
    expect(
      singleMaterialRetryBlock({
        need: failed,
        set: current,
        referenceCount: 3,
        shots: SHOTS,
        locked: false,
      }),
    ).toBeUndefined()
    expect(
      singleMaterialRetryBlock({
        need: need(2, 'draft'),
        set: current,
        referenceCount: 3,
        shots: SHOTS,
        locked: false,
      }),
    ).toContain('只有失败')
    expect(
      singleMaterialRetryBlock({
        need: failed,
        set: current,
        referenceCount: 3,
        shots: SHOTS,
        locked: true,
      }),
    ).toContain('执行或审核中')
    expect(
      singleMaterialRetryBlock({
        need: failed,
        set: current,
        referenceCount: VIDEO_MAX_REFERENCE_IMAGES,
        shots: SHOTS,
        locked: false,
      }),
    ).toContain('最多')
    expect(
      singleMaterialRetryBlock({
        need: { ...failed, shotIndexes: [1] },
        set: current,
        referenceCount: 3,
        shots: SHOTS,
        locked: false,
      }),
    ).toContain('需实拍')
  })
})
