/**
 * @file 角色卡展示规则测试
 * @description 覆盖设定图轮询判断、卡片设定图状态、视频工作室角色图片就绪状态、批量上传默认用途分配、识图提取素材挑选与表单构造、特征合并、新建后自动勾选角色、角色设定校验、图片上传表单字段顺序与一句话描述。
 */
import {
  AssetAuthenticity,
  type Character,
  CharacterImageRole,
  CharacterImageStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  appendSelectedCharacterId,
  assignNewCharacterImageRoles,
  buildCharacterImageForm,
  buildExtractTraitsForm,
  CHARACTER_SHEET_POLL_MS,
  characterReadiness,
  characterSheetState,
  characterSummary,
  mergeExtractedTraits,
  pickExtractableAssetIds,
  selectableCharacterParams,
  sheetPollInterval,
  toCharacterRequest,
} from './characters'

const IMAGE_ID = '00000000-0000-4000-8000-000000000001'
const ASSET_A = '00000000-0000-4000-8000-00000000000a'
const ASSET_B = '00000000-0000-4000-8000-00000000000b'
const ASSET_C = '00000000-0000-4000-8000-00000000000c'
const ASSET_D = '00000000-0000-4000-8000-00000000000d'

const generation = (
  status: CharacterImageStatus,
  running: boolean,
): NonNullable<Character['sheetGeneration']> => ({
  imageId: IMAGE_ID,
  round: 1,
  status,
  note: null,
  error: null,
  running,
})

describe('characters', () => {
  it('任一角色的设定图仍在生成时轮询', () => {
    expect(sheetPollInterval([])).toBe(false)
    expect(
      sheetPollInterval([
        { sheetGeneration: null },
        { sheetGeneration: generation(CharacterImageStatus.SUCCEEDED, false) },
      ]),
    ).toBe(false)
    expect(
      sheetPollInterval([{ sheetGeneration: generation(CharacterImageStatus.PENDING, true) }]),
    ).toBe(CHARACTER_SHEET_POLL_MS)
  })

  it('设定图状态：生成中与失败优先于已确认', () => {
    expect(characterSheetState({ sheetGeneration: null, confirmedSheetAssetId: null })).toBe('none')
    expect(characterSheetState({ sheetGeneration: null, confirmedSheetAssetId: ASSET_A })).toBe(
      'confirmed',
    )
    expect(
      characterSheetState({
        sheetGeneration: generation(CharacterImageStatus.RUNNING, true),
        confirmedSheetAssetId: ASSET_A,
      }),
    ).toBe('running')
    expect(
      characterSheetState({
        sheetGeneration: generation(CharacterImageStatus.FAILED, false),
        confirmedSheetAssetId: ASSET_A,
      }),
    ).toBe('failed')
  })

  it('出镜角色就绪状态区分已确认设定图、仅参考图与无图片', () => {
    expect(
      characterReadiness({ sheetGeneration: null, confirmedSheetAssetId: null, images: [] }),
    ).toEqual({ status: 'empty', label: '无图片', color: 'warning' })

    const dummyImg = { id: IMAGE_ID } as Character['images'][number]
    expect(
      characterReadiness({
        sheetGeneration: null,
        confirmedSheetAssetId: null,
        images: [dummyImg, dummyImg],
      }),
    ).toEqual({ status: 'reference_only', label: '仅参考图 2 张', color: 'blue' })

    expect(
      characterReadiness({
        sheetGeneration: null,
        confirmedSheetAssetId: ASSET_A,
        images: [dummyImg],
      }),
    ).toEqual({ status: 'confirmed', label: '已确认设定图', color: 'success' })
  })

  it('批量添加图片按剩余容量分配用途：首张正面，其余补充', () => {
    expect(assignNewCharacterImageRoles(0, 3)).toEqual([
      CharacterImageRole.FRONT,
      CharacterImageRole.EXTRA,
      CharacterImageRole.EXTRA,
    ])
    expect(assignNewCharacterImageRoles(2, 2)).toEqual([
      CharacterImageRole.EXTRA,
      CharacterImageRole.EXTRA,
    ])
    expect(assignNewCharacterImageRoles(7, 4)).toEqual([CharacterImageRole.EXTRA])
    expect(assignNewCharacterImageRoles(8, 2)).toEqual([])
  })

  it('识图提取优先挑选正面、已确认设定图与侧面，表单合计不超过 3 张', () => {
    const picked = pickExtractableAssetIds(
      [
        { assetId: ASSET_A, role: CharacterImageRole.EXTRA, sortOrder: 0 },
        { assetId: ASSET_B, role: CharacterImageRole.SIDE, sortOrder: 1 },
        { assetId: ASSET_C, role: CharacterImageRole.SHEET, sortOrder: 2 },
        { assetId: ASSET_D, role: CharacterImageRole.FRONT, sortOrder: 3 },
      ],
      ASSET_C,
    )
    expect(picked).toEqual([ASSET_D, ASSET_C, ASSET_B])

    const form = buildExtractTraitsForm({
      files: [new Blob(['a']), new Blob(['b'])],
      assetIds: [ASSET_A, ASSET_B],
    })
    expect(form.get('assetIds')).toBe(ASSET_A)
    expect(form.getAll('images')).toHaveLength(2)
  })

  it('合并识图结果与新建自动加入已选出镜角色', () => {
    expect(
      mergeExtractedTraits(
        { appearance: '原外观', wardrobe: '原服装' },
        { appearance: '新外观', wardrobe: ' ' },
      ),
    ).toEqual({ appearance: '新外观', wardrobe: '原服装' })

    expect(appendSelectedCharacterId(undefined, 'c1')).toEqual(['c1'])
    expect(appendSelectedCharacterId(['c1'], 'c1')).toEqual(['c1'])
    expect(appendSelectedCharacterId(['c1', 'c2', 'c3'], 'c4')).toEqual(['c1', 'c2', 'c3'])
    expect(selectableCharacterParams(' 林工 ')).toMatchObject({ keyword: '林工' })
  })

  it('角色设定去掉空白与换行后校验，清空的设定按空串提交', () => {
    expect(
      toCharacterRequest({ name: ' 小林\n', appearance: ' 短发 ', wardrobe: undefined }),
    ).toEqual({
      ok: true,
      value: { name: '小林', appearance: '短发', wardrobe: '', personality: '', speakingTone: '' },
    })
    expect(toCharacterRequest({ name: '  ' })).toEqual({
      ok: false,
      error: '请填写角色名称，最多 40 个字',
    })
    expect(toCharacterRequest({ name: '小林', personality: 'a'.repeat(501) })).toEqual({
      ok: false,
      error: '每项设定最多 500 个字',
    })
  })

  it('上传表单先放用途与真实性再放图片', () => {
    const form = buildCharacterImageForm(
      new Blob(['x']),
      CharacterImageRole.FRONT,
      AssetAuthenticity.REAL_PHOTO,
    )
    expect([...form.keys()]).toEqual(['role', 'authenticity', 'image'])
    expect(form.get('role')).toBe('front')
    expect([...buildCharacterImageForm(new Blob(['x']), CharacterImageRole.EXTRA).keys()]).toEqual([
      'role',
      'image',
    ])
  })

  it('一句话描述优先外观，其次服装', () => {
    expect(characterSummary({ appearance: ' 短发 ', wardrobe: '蓝色工装' })).toBe('短发')
    expect(characterSummary({ appearance: ' ', wardrobe: '蓝色工装' })).toBe('蓝色工装')
  })
})
