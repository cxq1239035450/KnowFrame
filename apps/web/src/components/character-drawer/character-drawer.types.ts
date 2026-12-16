/**
 * @file 角色抽屉组件接口定义
 * @description 定义跨角色库与视频工作室复用的角色抽屉所需的 Query / Mutation hooks 契约与新建角色暂存图片结构，避免公共组件直接发起请求或跨功能模块互相引用。
 */
import type {
  AddCharacterImageFromAssetRequest,
  Asset,
  AssetAuthenticity,
  Character,
  CharacterImageRole,
  ConfirmCharacterSheetRequest,
  CreateCharacterRequest,
  ExtractedCharacterTraits,
  GenerateCharacterSheetRequest,
  UpdateCharacterImageRequest,
  UpdateCharacterRequest,
} from '@knowframe/shared'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { UsePickableAssets } from '@/components/AssetPickerModal'

export interface CharacterDrawerApi {
  useCharacter: (id: string | undefined) => UseQueryResult<Character>
  useCreateCharacter: () => UseMutationResult<Character, Error, CreateCharacterRequest>
  useUpdateCharacter: () => UseMutationResult<
    Character,
    Error,
    { id: string; body: UpdateCharacterRequest }
  >
  useUploadCharacterImage: () => UseMutationResult<
    Character,
    Error,
    { id: string; form: FormData }
  >
  useAddCharacterImageFromAsset: () => UseMutationResult<
    Character,
    Error,
    { id: string; body: AddCharacterImageFromAssetRequest }
  >
  useUpdateCharacterImage: () => UseMutationResult<
    Character,
    Error,
    { id: string; imageId: string; body: UpdateCharacterImageRequest }
  >
  useRemoveCharacterImage: () => UseMutationResult<
    Character,
    Error,
    { id: string; imageId: string }
  >
  useGenerateCharacterSheet: () => UseMutationResult<
    Character,
    Error,
    { id: string; body: GenerateCharacterSheetRequest }
  >
  useConfirmCharacterSheet: () => UseMutationResult<
    Character,
    Error,
    { id: string; body: ConfirmCharacterSheetRequest }
  >
  useExtractCharacterTraits: () => UseMutationResult<ExtractedCharacterTraits, Error, FormData>
  usePickableCharacterAssets: UsePickableAssets
}

export type StagedCharacterImage =
  | {
      key: string
      kind: 'upload'
      name: string
      file: File
      previewUrl: string
      role: CharacterImageRole
      authenticity: AssetAuthenticity
    }
  | {
      key: string
      kind: 'asset'
      name: string
      asset: Asset
      previewUrl: string
      role: CharacterImageRole
    }
