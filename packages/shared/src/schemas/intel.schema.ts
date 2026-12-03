/**
 * @file 情报 schema
 * @description 定义情报资料及其溯源信息（来源、采集时间、发布时间、内容哈希）的数据结构。
 */
import { z } from 'zod'
import { IntelSourceType } from '../enums/intel.enum'
import { PaginationQuerySchema } from './common.schema'

/** 溯源信息，每条情报资料都必须携带 */
export const ProvenanceSchema = z.object({
  sourceType: z.enum(IntelSourceType),
  sourceUrl: z.url(),
  sourceName: z.string().min(1).max(200),
  fetchedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
})
export type Provenance = z.infer<typeof ProvenanceSchema>

/** 情报资料 */
export const IntelItemSchema = z.object({
  id: z.uuid(),
  taskId: z.uuid().nullable(),
  title: z.string(),
  content: z.string(),
  /** 内容哈希，用于去重 */
  contentHash: z.string(),
  provenance: ProvenanceSchema,
  createdAt: z.iso.datetime(),
})
export type IntelItem = z.infer<typeof IntelItemSchema>

/** 情报列表查询 */
export const IntelListQuerySchema = PaginationQuerySchema.extend({
  sourceType: z.enum(IntelSourceType).optional(),
  taskId: z.uuid().optional(),
})
export type IntelListQuery = z.infer<typeof IntelListQuerySchema>
