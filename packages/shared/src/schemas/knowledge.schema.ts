/**
 * @file 知识库 schema
 * @description 定义知识条目、版本、检索与知识图谱契约。图谱只返回当前视图可见的条目引用，不传递正文与向量。
 */
import { z } from 'zod'
import { KnowledgeEntryKind } from '../enums/knowledge.enum'
import { PaginationQuerySchema } from './common.schema'

/** 引用依据：检索结果和生成内容必须能追溯到具体条目版本与来源 */
export const CitationSchema = z.object({
  entryId: z.uuid(),
  version: z.number().int().min(1),
  title: z.string(),
  sourceUrl: z.url().nullable(),
})
export type Citation = z.infer<typeof CitationSchema>

/** 知识条目 */
export const KnowledgeEntrySchema = z.object({
  id: z.uuid(),
  kind: z.enum(KnowledgeEntryKind),
  title: z.string(),
  category: z.string().nullable(),
  /** 归属企业画像 id，旧版未归属记录不对工作空间开放 */
  profileId: z.uuid().nullable(),
  currentVersion: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type KnowledgeEntry = z.infer<typeof KnowledgeEntrySchema>

/** 知识条目版本：内容只追加不覆盖，每次更新生成新版本 */
export const KnowledgeVersionSchema = z.object({
  entryId: z.uuid(),
  version: z.number().int().min(1),
  content: z.string(),
  sourceUrl: z.url().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
})
export type KnowledgeVersion = z.infer<typeof KnowledgeVersionSchema>

/** 知识条目列表查询 */
export const KnowledgeListQuerySchema = PaginationQuerySchema.extend({
  kind: z.enum(KnowledgeEntryKind).optional(),
  /** 只允许当前工作空间的企业 id，缺省时沿用当前工作空间 */
  profileId: z.uuid().optional(),
})
export type KnowledgeListQuery = z.infer<typeof KnowledgeListQuerySchema>

export const KNOWLEDGE_GRAPH_LIMIT = 160
export const KNOWLEDGE_GRAPH_KEYWORD_MAX_LENGTH = 100

export const KnowledgeGraphQuerySchema = KnowledgeListQuerySchema.pick({
  profileId: true,
  kind: true,
}).extend({
  keyword: z.string().trim().max(KNOWLEDGE_GRAPH_KEYWORD_MAX_LENGTH).optional(),
})
export type KnowledgeGraphQuery = z.infer<typeof KnowledgeGraphQuerySchema>

/** 当前版本对图内其他条目的显式引用，有向，排除自引用。 */
export const KnowledgeGraphEntrySchema = KnowledgeEntrySchema.extend({
  sourceUrl: z.url().nullable(),
  relatedIds: z.array(z.uuid()).max(KNOWLEDGE_GRAPH_LIMIT - 1),
})
export type KnowledgeGraphEntry = z.infer<typeof KnowledgeGraphEntrySchema>

export const KnowledgeGraphSchema = z.object({
  total: z.int().nonnegative(),
  entries: z.array(KnowledgeGraphEntrySchema).max(KNOWLEDGE_GRAPH_LIMIT),
})
export type KnowledgeGraph = z.infer<typeof KnowledgeGraphSchema>

/** 检索请求 */
export const KnowledgeSearchRequestSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  topK: z.number().int().min(1).max(20).default(5),
  /** 只在这些条目类型中检索；不传时检索全部类型 */
  kinds: z.array(z.enum(KnowledgeEntryKind)).min(1).optional(),
  /** 只允许当前工作空间的企业 id，缺省时沿用当前工作空间 */
  profileId: z.uuid().optional(),
})
export type KnowledgeSearchRequest = z.infer<typeof KnowledgeSearchRequestSchema>

/** 检索命中项 */
export const KnowledgeSearchHitSchema = z.object({
  entryId: z.uuid(),
  version: z.number().int().min(1),
  title: z.string(),
  excerpt: z.string(),
  /** 相似度，0~1，越大越相关 */
  score: z.number(),
  citation: CitationSchema,
})
export type KnowledgeSearchHit = z.infer<typeof KnowledgeSearchHitSchema>
