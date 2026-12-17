/**
 * @file 知识检索服务
 * @description 按企业限定语义检索、画像与爆款规律的可见范围，读取最近入库的审核经验，返回附版本依据的当前知识。SQL 始终带企业条件，没有当前工作空间也未指定企业时直接返回空结果，不存在跨企业共享的知识；行业未指定的通用画像只在所属企业内参与匹配。
 */
import { Inject, Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import {
  type Citation,
  KnowledgeEntryKind,
  type KnowledgeSearchHit,
  type KnowledgeSearchRequest,
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  VIDEO_REVIEW_LESSON_RULE_MAX,
  VideoReviewLessonGroup,
  type VideoReviewLessonRef,
} from '@knowframe/shared'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import {
  EMBEDDING_DIMENSIONS,
  EXCERPT_LENGTH,
  PERSONA_CONTENT_MAX_CHARS,
  TREND_CONTENT_MAX_CHARS,
  TREND_SEARCH_LIMIT,
} from '../knowledge.constants'

interface RawHit {
  entryId: string
  version: number
  title: string
  content: string
  sourceUrl: string | null
  score: string | number
}

// ORDER BY 直接使用距离表达式，才能命中 HNSW 索引
const SEARCH_SELECT = `
  SELECT v.entry_id AS "entryId", v.version, e.title, v.content, v.source_url AS "sourceUrl",
         1 - (v.embedding <=> $1::vector) AS score
  FROM knowledge_versions v
  JOIN knowledge_entries e ON e.id = v.entry_id AND e.current_version = v.version`
const SEARCH_ORDER = `
  ORDER BY v.embedding <=> $1::vector
  LIMIT $2`

/** 按条目类型与归属企业拼出语义检索 SQL；$1 为查询向量、$2 为条数，过滤参数从 $3 依次追加。企业条件必带 */
export function buildSearchQuery(filters: {
  kinds: readonly KnowledgeEntryKind[] | null
  profileId: string
}): { sql: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.kinds) {
    params.push(filters.kinds)
    clauses.push(`e.kind = ANY($${params.length + 2})`)
  }
  params.push(filters.profileId)
  clauses.push(`e.profile_id = $${params.length + 2}::uuid`)
  return { sql: `${SEARCH_SELECT}\n  WHERE ${clauses.join(' AND ')}${SEARCH_ORDER}`, params }
}

const PERSONA_SQL = `
  SELECT v.entry_id AS "entryId", v.version, e.title, v.content, v.source_url AS "sourceUrl",
         v.metadata ->> 'placement' AS placement, v.metadata ->> 'market' AS market,
         v.metadata ->> 'language' AS language, v.metadata ->> 'topicId' AS "topicId",
         v.metadata ->> 'topicName' AS "topicName", v.created_at AS "updatedAt"
  FROM knowledge_entries e
  JOIN knowledge_versions v ON v.entry_id = e.id AND v.version = e.current_version
  WHERE e.kind = $1 AND v.metadata ->> 'placement' = ANY($2)
    AND e.profile_id = $3::uuid`

// topicId 参数为 null 时 = 比较结果为 null，只剩通用（未关联行业）的总结
const TREND_SQL = `
  SELECT v.entry_id AS "entryId", v.version, e.title, v.content, v.source_url AS "sourceUrl",
         v.metadata -> 'placements' AS placements, v.metadata ->> 'market' AS market,
         v.metadata ->> 'language' AS language, v.metadata ->> 'topicId' AS "topicId",
         v.metadata ->> 'topicName' AS "topicName", v.metadata ->> 'collectedAt' AS "collectedAt",
         v.created_at AS "updatedAt"
  FROM knowledge_entries e
  JOIN knowledge_versions v ON v.entry_id = e.id AND v.version = e.current_version
  WHERE e.kind = $1
    AND jsonb_typeof(v.metadata -> 'placements') = 'array'
    AND v.metadata -> 'placements' ?| $2::text[]
    AND (v.metadata ->> 'topicId' IS NULL OR v.metadata ->> 'topicId' = $3)
    AND e.profile_id = $5::uuid
  ORDER BY v.created_at DESC
  LIMIT $4`

const REVIEW_LESSON_SQL = `
  SELECT v.entry_id AS "entryId", v.version, e.title, v.content, v.source_url AS "sourceUrl",
         v.metadata ->> 'group' AS "group", v.metadata ->> 'rule' AS rule
  FROM knowledge_entries e
  JOIN knowledge_versions v ON v.entry_id = e.id AND v.version = e.current_version
  WHERE e.kind = $1 AND e.profile_id = $2::uuid
  ORDER BY v.created_at DESC
  LIMIT $3`

/** 审核经验当前版本的一行原始数据，分组与规则来自版本元数据 */
export interface ReviewLessonRow {
  entryId: string
  version: number
  title: string
  content: string
  sourceUrl: string | null
  group: string | null
  rule: string | null
}

const LESSON_GROUPS = new Set<string>(Object.values(VideoReviewLessonGroup))
const RULE_LINE = /^规则：(.+)$/m

/**
 * 把审核经验行转换为写脚本可用的经验（纯函数）：审批时可能编辑过正文，规则优先取正文中的“规则：”行，
 * 没有时用元数据中 Agent 归纳的规则；分组不合法或规则为空的行返回 null。
 */
export function toReviewLessonRef(row: ReviewLessonRow): VideoReviewLessonRef | null {
  if (!row.group || !LESSON_GROUPS.has(row.group)) return null
  const rule = (RULE_LINE.exec(row.content)?.[1] ?? row.rule ?? '').trim()
  if (!rule) return null
  return {
    citation: toCitation(row),
    group: row.group as VideoReviewLessonGroup,
    rule: Array.from(rule).slice(0, VIDEO_REVIEW_LESSON_RULE_MAX).join(''),
  }
}

/** 画像与投放目标的匹配程度：版位 + 市场 + 语言 / 版位 + 市场 / 仅版位 */
export type PersonaMatchLevel = 'exact' | 'market' | 'placement'

export interface PlacementPersonaQuery {
  /** 按优先级排列的版位，越靠前越优先 */
  placements: readonly SocialPlacement[]
  market: PublishMarket
  language: OutputLanguage | null
  /** 行业采集配置 id；该行业的优先，其次通用，不取其他行业的。为空时只取通用的 */
  topicId?: string | null
  /** 归属企业画像 id；缺省使用当前工作空间，两者都没有时不检索 */
  profileId?: string | null
}

/** 版位画像当前版本的一行原始数据，placement、market、language 来自版本元数据 */
export interface PersonaRow {
  entryId: string
  version: number
  title: string
  content: string
  sourceUrl: string | null
  placement: string | null
  market: string | null
  language: string | null
  /** 旧版本元数据可能没有行业字段 */
  topicId?: string | null
  topicName?: string | null
  updatedAt: Date | string
}

export interface RankedPersona {
  row: PersonaRow
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
  matchLevel: PersonaMatchLevel
}

export interface PlacementPersonaHit {
  entryId: string
  version: number
  title: string
  /** 当前版本的 Markdown 正文，超长时截断 */
  content: string
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
  matchLevel: PersonaMatchLevel
  /** 画像所属行业；通用画像为 null */
  topicId: string | null
  topicName: string | null
  citation: Citation
}

/** 爆款规律总结当前版本的一行原始数据，版位、市场、语言、行业与采集时间来自版本元数据 */
export interface TrendRow {
  entryId: string
  version: number
  title: string
  content: string
  sourceUrl: string | null
  placements: unknown
  market: string | null
  language: string | null
  topicId: string | null
  topicName: string | null
  collectedAt: string | null
  updatedAt: Date | string
}

export interface RankedTrend {
  row: TrendRow
  /** 总结覆盖的版位中优先级最高的一个 */
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
  matchLevel: PersonaMatchLevel
}

export interface TrendSummaryHit {
  entryId: string
  version: number
  title: string
  /** 当前版本的 Markdown 正文，超长时截断 */
  content: string
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
  matchLevel: PersonaMatchLevel
  topicId: string | null
  topicName: string | null
  citation: Citation
}

const SOCIAL_PLACEMENTS = new Set<string>(Object.values(SocialPlacement))
const PUBLISH_MARKETS = new Set<string>(Object.values(PublishMarket))
const OUTPUT_LANGUAGES = new Set<string>(Object.values(OutputLanguage))

const isSocialPlacement = (value: string | null): value is SocialPlacement =>
  value !== null && SOCIAL_PLACEMENTS.has(value)
const isPublishMarket = (value: string | null): value is PublishMarket =>
  value !== null && PUBLISH_MARKETS.has(value)
const isOutputLanguage = (value: string | null): value is OutputLanguage =>
  value !== null && OUTPUT_LANGUAGES.has(value)

const LEVEL_RANK: Record<PersonaMatchLevel, number> = { exact: 0, market: 1, placement: 2 }

/** 同行业为 0，通用为 1，其他行业返回 null（不参与挑选） */
function topicRank(
  rowTopicId: string | null | undefined,
  queryTopicId: string | null,
): number | null {
  if (!rowTopicId) return 1
  return queryTopicId !== null && rowTopicId === queryTopicId ? 0 : null
}

function matchLevelOf(
  market: PublishMarket,
  language: OutputLanguage | null,
  query: Pick<PlacementPersonaQuery, 'market' | 'language'>,
): PersonaMatchLevel {
  if (market !== query.market) return 'placement'
  return language === query.language ? 'exact' : 'market'
}

function compareKeys(a: number[], b: number[]): number {
  for (const [index, left] of a.entries()) {
    const diff = left - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

const toTime = (value: Date | string): number => {
  const time = value instanceof Date ? value.getTime() : Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

/**
 * 把版位画像按与投放目标的匹配度排序（纯函数）：同行业优先于通用（其他行业丢弃），再按版位优先级，再按匹配程度（版位 + 市场 + 语言 >
 * 版位 + 市场 > 仅版位；仅版位时全球通用画像优先于其他国家，语言一致的优先），最后按版本时间从新到旧。
 * 版位不在查询范围内或市场不合法的行被丢弃。
 */
export function rankPersonaCandidates(
  rows: readonly PersonaRow[],
  query: PlacementPersonaQuery,
): RankedPersona[] {
  const queryTopicId = query.topicId ?? null
  const ranked = rows.flatMap((row): Array<{ item: RankedPersona; topic: number }> => {
    if (!isSocialPlacement(row.placement) || !query.placements.includes(row.placement)) return []
    if (!isPublishMarket(row.market)) return []
    const topic = topicRank(row.topicId, queryTopicId)
    if (topic === null) return []
    const language = isOutputLanguage(row.language) ? row.language : null
    const matchLevel = matchLevelOf(row.market, language, query)
    return [
      { item: { row, placement: row.placement, market: row.market, language, matchLevel }, topic },
    ]
  })
  const score = ({ item, topic }: { item: RankedPersona; topic: number }): number[] => [
    topic,
    query.placements.indexOf(item.placement),
    LEVEL_RANK[item.matchLevel],
    item.matchLevel === 'placement' && item.market !== PublishMarket.GLOBAL ? 1 : 0,
    item.language === query.language ? 0 : 1,
    -toTime(item.row.updatedAt),
  ]
  return ranked
    .map(entry => ({ item: entry.item, key: score(entry) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map(({ item }) => item)
}

/**
 * 把爆款规律总结按与投放目标的匹配度排序（纯函数）：同行业优先于通用（其他行业丢弃），再按总结覆盖的
 * 最优先版位、匹配程度（同画像规则），最后按采集时间与版本时间从新到旧。没有覆盖查询版位或市场不合法的行被丢弃。
 */
export function rankTrendCandidates(
  rows: readonly TrendRow[],
  query: PlacementPersonaQuery,
): RankedTrend[] {
  const queryTopicId = query.topicId ?? null
  const ranked = rows.flatMap((row): Array<{ item: RankedTrend; topic: number }> => {
    const covered = Array.isArray(row.placements)
      ? row.placements.filter(
          (value): value is SocialPlacement =>
            typeof value === 'string' && isSocialPlacement(value),
        )
      : []
    const placement = query.placements.find(item => covered.includes(item))
    if (!placement || !isPublishMarket(row.market)) return []
    const topic = topicRank(row.topicId, queryTopicId)
    if (topic === null) return []
    const language = isOutputLanguage(row.language) ? row.language : null
    const matchLevel = matchLevelOf(row.market, language, query)
    return [{ item: { row, placement, market: row.market, language, matchLevel }, topic }]
  })
  const score = ({ item, topic }: { item: RankedTrend; topic: number }): number[] => [
    topic,
    query.placements.indexOf(item.placement),
    LEVEL_RANK[item.matchLevel],
    item.matchLevel === 'placement' && item.market !== PublishMarket.GLOBAL ? 1 : 0,
    item.language === query.language ? 0 : 1,
    -toTime(item.row.collectedAt ?? item.row.updatedAt),
    -toTime(item.row.updatedAt),
  ]
  return ranked
    .map(entry => ({ item: entry.item, key: score(entry) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map(({ item }) => item)
}

@Injectable()
export class KnowledgeSearchService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(LLM_PORT) private readonly llm: LlmPort,
  ) {}

  async search(request: KnowledgeSearchRequest): Promise<KnowledgeSearchHit[]> {
    const profileId = workspaceProfileId(request.profileId)
    if (!profileId) return []
    const [vector] = await this.llm.embed({
      texts: [request.query],
      dimensions: EMBEDDING_DIMENSIONS,
    })
    const kinds = request.kinds?.length ? [...new Set(request.kinds)] : null
    const { sql, params } = buildSearchQuery({ kinds, profileId })
    const rows: RawHit[] = await this.dataSource.query(sql, [
      toVectorLiteral(vector!),
      request.topK,
      ...params,
    ])
    return rows.map(row => ({
      entryId: row.entryId,
      version: row.version,
      title: row.title,
      excerpt: toExcerpt(row.content),
      score: Number(row.score),
      citation: toCitation(row),
    }))
  }

  /** 挑选与投放版位、市场、语言最匹配的已审批版位画像（当前版本）；没有该版位的画像时返回 null */
  async findPlacementPersona(input: PlacementPersonaQuery): Promise<PlacementPersonaHit | null> {
    const profileId = workspaceProfileId(input.profileId)
    if (input.placements.length === 0 || !profileId) return null
    const rows: PersonaRow[] = await this.dataSource.query(PERSONA_SQL, [
      KnowledgeEntryKind.PERSONA,
      [...input.placements],
      profileId,
    ])
    const [best] = rankPersonaCandidates(rows, input)
    if (!best) return null
    const { row } = best
    return {
      entryId: row.entryId,
      version: row.version,
      title: row.title,
      content: truncate(row.content.trim(), PERSONA_CONTENT_MAX_CHARS),
      placement: best.placement,
      market: best.market,
      language: best.language,
      matchLevel: best.matchLevel,
      topicId: row.topicId ?? null,
      topicName: row.topicName ?? null,
      citation: toCitation(row),
    }
  }

  /** 挑选与行业、投放版位、市场、语言最匹配的已审批爆款规律总结（当前版本）；没有时返回 null */
  async findTrendSummary(input: PlacementPersonaQuery): Promise<TrendSummaryHit | null> {
    const profileId = workspaceProfileId(input.profileId)
    if (input.placements.length === 0 || !profileId) return null
    const rows: TrendRow[] = await this.dataSource.query(TREND_SQL, [
      KnowledgeEntryKind.TREND,
      [...input.placements],
      input.topicId ?? null,
      TREND_SEARCH_LIMIT,
      profileId,
    ])
    const [best] = rankTrendCandidates(rows, input)
    if (!best) return null
    const { row } = best
    return {
      entryId: row.entryId,
      version: row.version,
      title: row.title,
      content: truncate(row.content.trim(), TREND_CONTENT_MAX_CHARS),
      placement: best.placement,
      market: best.market,
      language: best.language,
      matchLevel: best.matchLevel,
      topicId: row.topicId,
      topicName: row.topicName,
      citation: toCitation(row),
    }
  }

  /** 本企业已审批的审核经验（当前版本），最近入库的在前；没有企业时返回空数组 */
  async findReviewLessons(input: {
    profileId?: string | null
    limit: number
  }): Promise<VideoReviewLessonRef[]> {
    const profileId = workspaceProfileId(input.profileId)
    if (!profileId || input.limit <= 0) return []
    const rows: ReviewLessonRow[] = await this.dataSource.query(REVIEW_LESSON_SQL, [
      KnowledgeEntryKind.REVIEW_LESSON,
      profileId,
      input.limit,
    ])
    return rows.flatMap(row => toReviewLessonRef(row) ?? [])
  }
}

const toVectorLiteral = (vector: number[]): string => `[${vector.join(',')}]`

const toCitation = (row: {
  entryId: string
  version: number
  title: string
  sourceUrl: string | null
}): Citation => ({
  entryId: row.entryId,
  version: row.version,
  title: row.title,
  sourceUrl: row.sourceUrl,
})

const truncate = (content: string, max: number): string => {
  const chars = Array.from(content)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : content
}

const toExcerpt = (content: string): string => truncate(content, EXCERPT_LENGTH)
