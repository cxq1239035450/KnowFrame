/**
 * @file 情报接口与 Query hooks
 * @description 封装情报资料分页查询。
 */
import { IntelItemSchema, type IntelListQuery, pageResultSchema } from '@knowframe/shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { request } from '@/lib/request'

const IntelPageSchema = pageResultSchema(IntelItemSchema)

export function useIntelList(query: Partial<IntelListQuery>) {
  return useQuery({
    queryKey: ['intel-items', query],
    queryFn: ({ signal }) => request('/intel-items', { query, schema: IntelPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}
