/**
 * @file 视频工作室的角色选择列表接口
 * @description 新建脚本任务时可选的角色列表：只列当前工作空间的可用角色，支持按关键词远程搜索，有设定图在生成时自动轮询。与角色库页面共用角色缓存键。
 */
import { type Character, CharacterPageSchema, type PageResult } from '@knowframe/shared'
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { characterKeys, selectableCharacterParams, sheetPollInterval } from '@/lib/characters'
import { request } from '@/lib/request'

export function useSelectableCharacters(keyword?: string): UseQueryResult<PageResult<Character>> {
  const params = selectableCharacterParams(keyword)
  return useQuery({
    queryKey: characterKeys.list(params),
    queryFn: ({ signal }) =>
      request('/characters', {
        query: { ...params },
        schema: CharacterPageSchema,
        signal,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: query => sheetPollInterval(query.state.data?.items ?? []),
  })
}
