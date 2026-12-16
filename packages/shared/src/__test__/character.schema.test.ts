/**
 * @file 角色卡 schema 测试
 * @description 覆盖角色名称与设定的合法与非法样例、列表查询默认值、修改请求至少一项、图片上传表单与调整请求、从图片提取外观与服装请求及响应、设定图确认请求，以及生成任务选用角色 id 的 multipart 逗号分隔解析、数量上限与去重。
 */
import { describe, expect, it } from 'vitest'
import {
  AddCharacterImageFromAssetRequestSchema,
  CHARACTER_MAX_EXTRACT_IMAGES,
  CHARACTER_MAX_IMAGES,
  CHARACTER_MAX_NAME,
  CharacterImageRole,
  CharacterListQuerySchema,
  CharacterStatus,
  ConfirmCharacterSheetRequestSchema,
  CreateCharacterRequestSchema,
  CreateVideoGenerationRequestSchema,
  ExtractCharacterTraitsRequestSchema,
  ExtractedCharacterTraitsSchema,
  UpdateCharacterImageRequestSchema,
  UpdateCharacterRequestSchema,
  UploadCharacterImageRequestSchema,
  VIDEO_MAX_CHARACTERS,
  VideoCharacterIdsSchema,
} from '../index'

const ID_A = '00000000-0000-4000-8000-00000000000a'
const ID_B = '00000000-0000-4000-8000-00000000000b'
const ID_C = '00000000-0000-4000-8000-00000000000c'
const ID_D = '00000000-0000-4000-8000-00000000000d'

describe('角色卡 schema', () => {
  it('创建角色：名称必填单行、不超过上限，设定默认空串', () => {
    expect(CreateCharacterRequestSchema.parse({ name: ' 小林 ' })).toEqual({
      name: '小林',
      appearance: '',
      wardrobe: '',
      personality: '',
      speakingTone: '',
    })
    expect(CreateCharacterRequestSchema.safeParse({ name: '' }).success).toBe(false)
    expect(CreateCharacterRequestSchema.safeParse({ name: '小\n林' }).success).toBe(false)
    expect(
      CreateCharacterRequestSchema.safeParse({ name: 'x'.repeat(CHARACTER_MAX_NAME + 1) }).success,
    ).toBe(false)
    expect(
      CreateCharacterRequestSchema.safeParse({ name: '小林', appearance: 'x'.repeat(501) }).success,
    ).toBe(false)
  })

  it('列表查询默认只列可用角色，空关键词视为未填', () => {
    expect(CharacterListQuerySchema.parse({ keyword: ' ' })).toEqual({
      page: 1,
      pageSize: 20,
      status: CharacterStatus.ACTIVE,
    })
    expect(CharacterListQuerySchema.parse({ status: 'archived' }).status).toBe('archived')
    expect(CharacterListQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false)
  })

  it('修改请求至少一项，音色 id 可清除', () => {
    expect(UpdateCharacterRequestSchema.safeParse({}).success).toBe(false)
    expect(UpdateCharacterRequestSchema.parse({ voiceId: null })).toEqual({ voiceId: null })
    expect(UpdateCharacterRequestSchema.parse({ status: 'archived' })).toEqual({
      status: 'archived',
    })
  })

  it('图片上传表单与素材库添加默认作为补充图', () => {
    expect(UploadCharacterImageRequestSchema.parse({ role: '' })).toEqual({
      role: CharacterImageRole.EXTRA,
    })
    expect(
      UploadCharacterImageRequestSchema.parse({ role: 'front', authenticity: 'real_photo' }),
    ).toEqual({ role: 'front', authenticity: 'real_photo' })
    expect(UploadCharacterImageRequestSchema.safeParse({ role: 'top' }).success).toBe(false)
    expect(AddCharacterImageFromAssetRequestSchema.parse({ assetId: ID_A })).toEqual({
      assetId: ID_A,
      role: CharacterImageRole.EXTRA,
    })
    expect(AddCharacterImageFromAssetRequestSchema.safeParse({ assetId: 'x' }).success).toBe(false)
  })

  it('调整图片：至少一项，排序不超过图片上限', () => {
    expect(UpdateCharacterImageRequestSchema.safeParse({}).success).toBe(false)
    expect(UpdateCharacterImageRequestSchema.parse({ sortOrder: 0 })).toEqual({ sortOrder: 0 })
    expect(
      UpdateCharacterImageRequestSchema.safeParse({ sortOrder: CHARACTER_MAX_IMAGES }).success,
    ).toBe(false)
  })

  it('确认设定图可取消确认', () => {
    expect(ConfirmCharacterSheetRequestSchema.parse({ imageId: null })).toEqual({ imageId: null })
    expect(ConfirmCharacterSheetRequestSchema.safeParse({}).success).toBe(false)
  })

  it('从图片提取外观与服装：支持逗号分隔素材 id、去重与上限校验，返回文字不超过上限', () => {
    expect(ExtractCharacterTraitsRequestSchema.parse({})).toEqual({})
    expect(ExtractCharacterTraitsRequestSchema.parse({ assetIds: ' ' })).toEqual({})
    expect(ExtractCharacterTraitsRequestSchema.parse({ assetIds: `${ID_A}, ${ID_B}` })).toEqual({
      assetIds: [ID_A, ID_B],
    })
    expect(
      ExtractCharacterTraitsRequestSchema.safeParse({ assetIds: `${ID_A},${ID_A}` }).success,
    ).toBe(false)
    const tooManyAssets = [ID_A, ID_B, ID_C, ID_D].slice(0, CHARACTER_MAX_EXTRACT_IMAGES + 1)
    expect(
      ExtractCharacterTraitsRequestSchema.safeParse({ assetIds: tooManyAssets }).success,
    ).toBe(false)
    expect(
      ExtractedCharacterTraitsSchema.parse({ appearance: ' 短发 ', wardrobe: ' 深蓝工装 ' }),
    ).toEqual({ appearance: '短发', wardrobe: '深蓝工装' })
    expect(
      ExtractedCharacterTraitsSchema.safeParse({ appearance: 'x'.repeat(501), wardrobe: '' })
        .success,
    ).toBe(false)
  })

  it('生成任务选用角色：逗号分隔或数组，空串视为未选，限制数量且不能重复', () => {
    expect(VideoCharacterIdsSchema.parse(`${ID_A}, ${ID_B}`)).toEqual([ID_A, ID_B])
    expect(VideoCharacterIdsSchema.parse([ID_A])).toEqual([ID_A])
    expect(VideoCharacterIdsSchema.parse('')).toBeUndefined()
    expect(VideoCharacterIdsSchema.safeParse(`${ID_A},${ID_A}`).success).toBe(false)
    expect(VideoCharacterIdsSchema.safeParse('not-a-uuid').success).toBe(false)
    const tooMany = [ID_A, ID_B, ID_C, ID_D].slice(0, VIDEO_MAX_CHARACTERS + 1)
    expect(VideoCharacterIdsSchema.safeParse(tooMany).success).toBe(false)
    expect(
      CreateVideoGenerationRequestSchema.parse({ inputText: '演示', characterIds: ID_C })
        .characterIds,
    ).toEqual([ID_C])
  })
})
