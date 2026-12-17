/**
 * @file 知识条目展示配置与纯函数
 * @description 知识条目类型的标签配置、机器分类值到中文的映射（与类型重复时不再单独展示）、把版本列表拆成当前版本与历史版本，以及从版本元数据中提取入库评估、bot 校验与参考证据等溯源信息；纯函数，不发请求。
 */
import {
  type KnowledgeEntry,
  KnowledgeEntryKind,
  type KnowledgeVersion,
  SCORECARD_VERDICT_LABELS,
  ScorecardVerdict,
} from '@knowframe/shared'
import { z } from 'zod'

export interface TagMeta {
  label: string
  color: string
}

export const KIND_META: Record<KnowledgeEntryKind, TagMeta> = {
  [KnowledgeEntryKind.SOURCE]: { label: '外部资料', color: 'blue' },
  [KnowledgeEntryKind.WORK]: { label: '归档作品', color: 'gold' },
  [KnowledgeEntryKind.ANALYSIS]: { label: '视频分析', color: 'purple' },
  [KnowledgeEntryKind.PERSONA]: { label: '用户画像', color: 'cyan' },
  [KnowledgeEntryKind.TREND]: { label: '爆款规律', color: 'magenta' },
  [KnowledgeEntryKind.ENTERPRISE]: { label: '企业画像', color: 'geekblue' },
  [KnowledgeEntryKind.REVIEW_LESSON]: { label: '审核经验', color: 'volcano' },
}

export const EMPTY_TEXT = '—'

/** 后端写入的机器分类值；人工填写的中文分类原样展示 */
const CATEGORY_LABELS: Record<string, string> = {
  industry: '行业资讯',
  video: '视频作品',
  'video-analysis': '视频分析',
  trend: '爆款规律',
  persona: '用户画像',
  'audience-persona': '用户画像',
  enterprise: '企业画像',
}

/** 分类的中文名；为空或与类型同义时返回 undefined，避免重复展示 */
export function entryCategoryLabel(
  entry: Pick<KnowledgeEntry, 'kind' | 'category'>,
): string | undefined {
  const raw = entry.category?.trim()
  if (!raw) return undefined
  const label = CATEGORY_LABELS[raw] ?? raw
  return label === KIND_META[entry.kind].label ? undefined : label
}

export interface SplitVersions {
  current: KnowledgeVersion | undefined
  history: KnowledgeVersion[]
}

/** 当前版本优先取条目记录的版本号，取不到时用最大版本；历史版本按版本号从新到旧 */
export function splitVersions(
  versions: readonly KnowledgeVersion[],
  currentVersion?: number,
): SplitVersions {
  const sorted = [...versions].sort((a, b) => b.version - a.version)
  const current = sorted.find(item => item.version === currentVersion) ?? sorted[0]
  return { current, history: sorted.filter(item => item !== current) }
}

const ScoreSchema = z.object({ score: z.number() })
const ScorecardMetaSchema = ScoreSchema.extend({ verdict: z.enum(ScorecardVerdict) })
const EvidenceSchema = z.object({ url: z.url(), note: z.string().optional() })

export interface VersionProvenance {
  assessmentScore: number | undefined
  scorecard: { score: number; verdictLabel: string } | undefined
  evidence: { url: string; note: string | undefined }[]
}

/** 元数据由各来源模块写入、结构不固定，逐项校验，不符合预期的字段直接忽略 */
export function extractProvenance(metadata: KnowledgeVersion['metadata']): VersionProvenance {
  const assessment = ScoreSchema.safeParse(metadata?.assessment)
  const scorecard = ScorecardMetaSchema.safeParse(metadata?.scorecard)
  const evidence = z.array(z.unknown()).safeParse(metadata?.evidence)
  return {
    assessmentScore: assessment.success ? assessment.data.score : undefined,
    scorecard: scorecard.success
      ? {
          score: scorecard.data.score,
          verdictLabel: SCORECARD_VERDICT_LABELS[scorecard.data.verdict],
        }
      : undefined,
    evidence: evidence.success
      ? evidence.data.flatMap(item => {
          const parsed = EvidenceSchema.safeParse(item)
          return parsed.success ? [{ url: parsed.data.url, note: parsed.data.note }] : []
        })
      : [],
  }
}
