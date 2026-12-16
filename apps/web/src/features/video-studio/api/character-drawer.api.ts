/**
 * @file 视频工作室的内嵌角色抽屉接口
 * @description 为视频工作室页内嵌的公共角色抽屉提供角色详情、创建与修改、识图提取外观与服装、图片上传与素材库挑图、设定图生成与确认 hooks，与角色库共用缓存键。
 */
import {
  type AddCharacterImageFromAssetRequest,
  type Asset,
  AssetKind,
  AssetPageSchema,
  AssetStatus,
  type Character,
  CharacterSchema,
  type ConfirmCharacterSheetRequest,
  type CreateCharacterRequest,
  type ExtractedCharacterTraits,
  ExtractedCharacterTraitsSchema,
  type GenerateCharacterSheetRequest,
  type PageResult,
  type UpdateCharacterImageRequest,
  type UpdateCharacterRequest,
} from '@knowframe/shared'
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  type UseMutationResult,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import type { PickableAssetParams } from '@/components/AssetPickerModal'
import type { CharacterDrawerApi } from '@/components/character-drawer/character-drawer.types'
import { assetKeys } from '@/lib/asset-library'
import { characterKeys, sheetPollInterval } from '@/lib/characters'
import { request } from '@/lib/request'

const characterPath = (id: string): string => `/characters/${id}`

function storeCharacter(queryClient: QueryClient, character: Character): Promise<void> {
  queryClient.setQueryData(characterKeys.detail(character.id), character)
  return queryClient.invalidateQueries({ queryKey: characterKeys.lists })
}

function useCharacter(id: string | undefined): UseQueryResult<Character> {
  return useQuery({
    queryKey: characterKeys.detail(id ?? ''),
    queryFn: ({ signal }) => request(characterPath(id ?? ''), { schema: CharacterSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: query => sheetPollInterval(query.state.data ? [query.state.data] : []),
  })
}

function useCreateCharacter(): UseMutationResult<Character, Error, CreateCharacterRequest> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateCharacterRequest) =>
      request('/characters', { method: 'POST', body, schema: CharacterSchema }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useExtractCharacterTraits(): UseMutationResult<ExtractedCharacterTraits, Error, FormData> {
  return useMutation({
    mutationFn: (form: FormData) =>
      request('/characters/extract-traits', {
        method: 'POST',
        body: form,
        schema: ExtractedCharacterTraitsSchema,
      }),
  })
}

function useUpdateCharacter(): UseMutationResult<
  Character,
  Error,
  { id: string; body: UpdateCharacterRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCharacterRequest }) =>
      request(characterPath(id), { method: 'PATCH', body, schema: CharacterSchema }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useUploadCharacterImage(): UseMutationResult<
  Character,
  Error,
  { id: string; form: FormData }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, form }: { id: string; form: FormData }) =>
      request(`${characterPath(id)}/images`, {
        method: 'POST',
        body: form,
        schema: CharacterSchema,
      }),
    onSuccess: character => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
      return storeCharacter(queryClient, character)
    },
  })
}

function useAddCharacterImageFromAsset(): UseMutationResult<
  Character,
  Error,
  { id: string; body: AddCharacterImageFromAssetRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: AddCharacterImageFromAssetRequest }) =>
      request(`${characterPath(id)}/images/from-asset`, {
        method: 'POST',
        body,
        schema: CharacterSchema,
      }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useUpdateCharacterImage(): UseMutationResult<
  Character,
  Error,
  { id: string; imageId: string; body: UpdateCharacterImageRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      imageId,
      body,
    }: {
      id: string
      imageId: string
      body: UpdateCharacterImageRequest
    }) =>
      request(`${characterPath(id)}/images/${imageId}`, {
        method: 'PATCH',
        body,
        schema: CharacterSchema,
      }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useRemoveCharacterImage(): UseMutationResult<
  Character,
  Error,
  { id: string; imageId: string }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, imageId }: { id: string; imageId: string }) =>
      request(`${characterPath(id)}/images/${imageId}`, {
        method: 'DELETE',
        schema: CharacterSchema,
      }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useGenerateCharacterSheet(): UseMutationResult<
  Character,
  Error,
  { id: string; body: GenerateCharacterSheetRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: GenerateCharacterSheetRequest }) =>
      request(`${characterPath(id)}/sheet-generations`, {
        method: 'POST',
        body,
        schema: CharacterSchema,
      }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function useConfirmCharacterSheet(): UseMutationResult<
  Character,
  Error,
  { id: string; body: ConfirmCharacterSheetRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ConfirmCharacterSheetRequest }) =>
      request(`${characterPath(id)}/confirmed-sheet`, {
        method: 'PUT',
        body,
        schema: CharacterSchema,
      }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

function usePickableCharacterAssets(
  params: PickableAssetParams,
  enabled: boolean,
): UseQueryResult<PageResult<Asset>> {
  const query = { ...params, kind: AssetKind.IMAGE, status: AssetStatus.ACTIVE }
  return useQuery({
    queryKey: assetKeys.list(query),
    queryFn: ({ signal }) => request('/assets', { query, schema: AssetPageSchema, signal }),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export const videoCharacterDrawerApi: CharacterDrawerApi = {
  useCharacter,
  useCreateCharacter,
  useUpdateCharacter,
  useUploadCharacterImage,
  useAddCharacterImageFromAsset,
  useUpdateCharacterImage,
  useRemoveCharacterImage,
  useGenerateCharacterSheet,
  useConfirmCharacterSheet,
  useExtractCharacterTraits,
  usePickableCharacterAssets,
}
