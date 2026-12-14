/**
 * @file 素材拓展协议测试
 * @description 验证素材需求、需求清单（含版本列表）、保存待确认需求、确认生成、继续优化请求与路径参数的合法与非法样例，以及禁止在提示词、用途、名称与修改说明中出现实拍与待补充标记。
 */
import { describe, expect, it } from 'vitest'
import {
  VIDEO_MAX_MATERIAL_INSTRUCTION,
  VIDEO_MAX_MATERIAL_NEEDS,
} from '../constants/video-material.constants'
import {
  GenerateVideoMaterialNeedsRequestSchema,
  ProposeVideoMaterialNeedsRequestSchema,
  RefineVideoMaterialNeedRequestSchema,
  SaveVideoMaterialNeedsRequestSchema,
  VideoMaterialNeedDraftSchema,
  VideoMaterialNeedParamSchema,
  VideoMaterialNeedSetSchema,
  VideoMaterialVersionParamSchema,
  VideoMaterialVersionSchema,
} from '../schemas/video-material.schema'
import { isLiveFootageShot } from '../video-production-guards'

const ID = '00000000-0000-4000-8000-000000000001'
const GEN = '00000000-0000-4000-8000-000000000002'
const draft = { shotIndexes: [0, 2], purpose: '车间背景', prompt: '明亮的装配车间', name: '车间' }
const need = {
  ...draft,
  id: ID,
  generationId: GEN,
  origin: 'agent',
  status: 'draft',
  imageId: null,
  imageUrl: null,
  error: null,
  note: null,
  attempt: 0,
  versions: [],
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
}
const version = {
  id: '00000000-0000-4000-8000-000000000003',
  needId: ID,
  version: 2,
  instruction: '背景更暗',
  status: 'completed',
  imageUrl: '/v2/image',
  error: null,
  adopted: false,
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
}

describe('素材拓展协议', () => {
  it('需求项：目标镜头至少一个且不重复，名称、用途、提示词去除首尾空白', () => {
    expect(
      VideoMaterialNeedDraftSchema.parse({ ...draft, name: ' 车间 ', purpose: ' 车间背景 ' }),
    ).toEqual(draft)
    for (const shotIndexes of [[], [1, 1], [-1], [0.5]]) {
      expect(VideoMaterialNeedDraftSchema.safeParse({ ...draft, shotIndexes }).success).toBe(false)
    }
    for (const patch of [
      { name: '' },
      { name: '字'.repeat(41) },
      { name: '车\n间' },
      { purpose: '字'.repeat(61) },
      { prompt: '字'.repeat(801) },
      { prompt: ' ' },
    ]) {
      expect(VideoMaterialNeedDraftSchema.safeParse({ ...draft, ...patch }).success).toBe(false)
    }
  })

  it('提示词、用途与名称不能含【需实拍素材】或[待补充：…]', () => {
    for (const patch of [
      { prompt: '【需实拍素材】工厂外景' },
      { prompt: '展示 [待补充：认证编号]' },
      { purpose: '[待补充:客户]' },
      { name: '【需实拍素材】' },
    ]) {
      expect(VideoMaterialNeedDraftSchema.safeParse({ ...draft, ...patch }).success).toBe(false)
    }
  })

  it('保存请求：最多上限条，名称与 id 不能重复', () => {
    expect(SaveVideoMaterialNeedsRequestSchema.safeParse({ items: [] }).success).toBe(true)
    expect(
      SaveVideoMaterialNeedsRequestSchema.safeParse({
        items: [
          { ...draft, id: ID },
          { ...draft, name: '仓库' },
        ],
      }).success,
    ).toBe(true)
    expect(
      SaveVideoMaterialNeedsRequestSchema.safeParse({ items: [draft, { ...draft }] }).success,
    ).toBe(false)
    expect(
      SaveVideoMaterialNeedsRequestSchema.safeParse({
        items: [
          { ...draft, id: ID },
          { ...draft, id: ID, name: '仓库' },
        ],
      }).success,
    ).toBe(false)
    const many = Array.from({ length: VIDEO_MAX_MATERIAL_NEEDS + 1 }, (_, i) => ({
      ...draft,
      name: `素材${i}`,
    }))
    expect(SaveVideoMaterialNeedsRequestSchema.safeParse({ items: many }).success).toBe(false)
  })

  it('生成请求至少一项且不重复；分析请求可不带请求体', () => {
    expect(GenerateVideoMaterialNeedsRequestSchema.safeParse({ ids: [ID] }).success).toBe(true)
    expect(GenerateVideoMaterialNeedsRequestSchema.safeParse({ ids: [] }).success).toBe(false)
    expect(GenerateVideoMaterialNeedsRequestSchema.safeParse({ ids: [ID, ID] }).success).toBe(false)
    expect(GenerateVideoMaterialNeedsRequestSchema.safeParse({ ids: ['x'] }).success).toBe(false)
    expect(ProposeVideoMaterialNeedsRequestSchema.parse(undefined)).toEqual({})
    expect(
      ProposeVideoMaterialNeedsRequestSchema.safeParse({ note: '字'.repeat(501) }).success,
    ).toBe(false)
  })

  it('需求清单与路径参数', () => {
    const set = { generationId: GEN, items: [need], proposing: false, proposalError: null }
    expect(VideoMaterialNeedSetSchema.safeParse(set).success).toBe(true)
    expect(
      VideoMaterialNeedSetSchema.safeParse({ ...set, items: [{ ...need, status: 'done' }] })
        .success,
    ).toBe(false)
    expect(
      VideoMaterialNeedSetSchema.safeParse({ ...set, items: [{ ...need, origin: 'bot' }] }).success,
    ).toBe(false)
    expect(VideoMaterialNeedParamSchema.safeParse({ id: GEN, needId: ID }).success).toBe(true)
    expect(VideoMaterialNeedParamSchema.safeParse({ id: GEN, needId: 'x' }).success).toBe(false)
  })

  it('版本：版本号从 1 开始，v1 的修改说明为空', () => {
    expect(VideoMaterialVersionSchema.safeParse(version).success).toBe(true)
    expect(
      VideoMaterialVersionSchema.safeParse({ ...version, version: 1, instruction: null }).success,
    ).toBe(true)
    expect(VideoMaterialVersionSchema.safeParse({ ...version, version: 0 }).success).toBe(false)
    expect(VideoMaterialVersionSchema.safeParse({ ...version, adopted: 'yes' }).success).toBe(false)
    const set = {
      generationId: GEN,
      items: [{ ...need, versions: [version] }],
      proposing: false,
      proposalError: null,
    }
    expect(VideoMaterialNeedSetSchema.safeParse(set).success).toBe(true)
    const { versions: _versions, ...withoutVersions } = need
    expect(VideoMaterialNeedSetSchema.safeParse({ ...set, items: [withoutVersions] }).success).toBe(
      false,
    )
  })

  it('继续优化：修改说明去除首尾空白，不能为空、过长或含标记', () => {
    expect(RefineVideoMaterialNeedRequestSchema.parse({ instruction: ' 背景更暗 ' })).toEqual({
      instruction: '背景更暗',
    })
    for (const instruction of [
      '',
      '   ',
      '字'.repeat(VIDEO_MAX_MATERIAL_INSTRUCTION + 1),
      '改成【需实拍素材】',
      '加上[待补充：证书]',
    ]) {
      expect(RefineVideoMaterialNeedRequestSchema.safeParse({ instruction }).success).toBe(false)
    }
    expect(RefineVideoMaterialNeedRequestSchema.safeParse({}).success).toBe(false)
    expect(
      VideoMaterialVersionParamSchema.safeParse({ id: GEN, needId: ID, versionId: version.id })
        .success,
    ).toBe(true)
    expect(
      VideoMaterialVersionParamSchema.safeParse({ id: GEN, needId: ID, versionId: 'x' }).success,
    ).toBe(false)
  })

  it('识别需实拍的分镜', () => {
    expect(isLiveFootageShot({ visual: '【需实拍素材】工厂外景' })).toBe(true)
    expect(isLiveFootageShot({ visual: '产品特写' })).toBe(false)
  })
})
