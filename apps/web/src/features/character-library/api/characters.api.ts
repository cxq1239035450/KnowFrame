/**
 * @file 角色库接口与 Query hooks
 * @description 封装角色列表（翻页保留上一页，有设定图在生成时轮询）、角色详情（设定图生成中时轮询）、创建与修改（含归档、恢复）、从参考图提取外观与服装、图片的上传、从素材库添加、调整与删除、提交设定图生成与确认设定图，以及给角色挑图用的素材列表。导出供公共 CharacterDrawer 使用的 hooks 集合。
 */
import {
  type AddCharacterImageFromAssetRequest,
  type Asset,
  AssetKind,
  AssetPageSchema,
  AssetStatus,
  type Character,
  CharacterPageSchema,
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
import { type CharacterListParams, characterKeys, sheetPollInterval } from '@/lib/characters'
import { request } from '@/lib/request'

const characterPath = (id: string): string => `/characters/${id}`

function storeCharacter(queryClient: QueryClient, character: Character): Promise<void> {
  queryClient.setQueryData(characterKeys.detail(character.id), character)
  return queryClient.invalidateQueries({ queryKey: characterKeys.lists })
}

export function useCharacters(params: CharacterListParams): UseQueryResult<PageResult<Character>> {
  return useQuery({
    queryKey: characterKeys.list(params),
    queryFn: ({ signal }) =>
      request('/characters', { query: { ...params }, schema: CharacterPageSchema, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: query => sheetPollInterval(query.state.data?.items ?? []),
  })
}

export function useCharacter(id: string | undefined): UseQueryResult<Character> {
  return useQuery({
    queryKey: characterKeys.detail(id ?? ''),
    queryFn: ({ signal }) => request(characterPath(id ?? ''), { schema: CharacterSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: query => sheetPollInterval(query.state.data ? [query.state.data] : []),
  })
}

export function useCreateCharacter(): UseMutationResult<Character, Error, CreateCharacterRequest> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateCharacterRequest) =>
      request('/characters', { method: 'POST', body, schema: CharacterSchema }),
    onSuccess: character => storeCharacter(queryClient, character),
  })
}

export function useExtractCharacterTraits(): UseMutationResult<
  ExtractedCharacterTraits,
  Error,
  FormData
> {
  return useMutation({
    mutationFn: (form: FormData) =>
      request('/characters/extract-traits', {
        method: 'POST',
        body: form,
        schema: ExtractedCharacterTraitsSchema,
      }),
  })
}

export function useUpdateCharacter(): UseMutationResult<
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

export function useUploadCharacterImage(): UseMutationResult<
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

export function useAddCharacterImageFromAsset(): UseMutationResult<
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

export function useUpdateCharacterImage(): UseMutationResult<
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

export function useRemoveCharacterImage(): UseMutationResult<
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

export function useGenerateCharacterSheet(): UseMutationResult<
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

export function useConfirmCharacterSheet(): UseMutationResult<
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

/** 给角色挑图只列可用的图片素材，弹窗打开时才查询 */
export function usePickableCharacterAssets(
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

export const characterDrawerApi: CharacterDrawerApi = {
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
