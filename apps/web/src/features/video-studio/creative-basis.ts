/**
 * @file 创作依据与发布文案展示
 * @description 纯函数：把创作依据中的资料编号（P1 行业版位画像、T1 爆款规律、K1… 知识库资料）对应到生成任务保存的引用，给出审核经验的 [L*] 编号，拼出可直接粘贴到平台的发布文本，并把发布文案编辑表单转换为请求体（Hashtag 按共享规则规范化与校验）。
 */
import {
  type Citation,
  type UpdateVideoPublishCopyRequest,
  UpdateVideoPublishCopyRequestSchema,
  type VideoGeneration,
} from '@knowframe/shared'

export type CreativeRefKind = 'persona' | 'trend' | 'knowledge'

export interface CreativeRefView {
  ref: string
  kind: CreativeRefKind
  /** 资料类型的中文名 */
  kindLabel: string
  /** 编号已不对应任何保存的引用时为 null */
  citation: Citation | null
}

const KIND_LABELS: Record<CreativeRefKind, string> = {
  persona: '行业版位画像',
  trend: '爆款规律',
  knowledge: '知识库资料',
}

type CitationSource = Pick<VideoGeneration, 'personaCitation' | 'trendCitation' | 'citations'>

export function resolveCreativeRef(generation: CitationSource, ref: string): CreativeRefView {
  if (ref === 'P1') {
    return {
      ref,
      kind: 'persona',
      kindLabel: KIND_LABELS.persona,
      citation: generation.personaCitation,
    }
  }
  if (ref === 'T1') {
    return { ref, kind: 'trend', kindLabel: KIND_LABELS.trend, citation: generation.trendCitation }
  }
  const index = Number(ref.slice(1)) - 1
  return {
    ref,
    kind: 'knowledge',
    kindLabel: KIND_LABELS.knowledge,
    citation: ref.startsWith('K') ? (generation.citations[index] ?? null) : null,
  }
}

/** 写脚本时参考的全部资料，顺序为 P1、T1、K1… */
export function listReferencedSources(generation: CitationSource): CreativeRefView[] {
  const refs = [
    ...(generation.personaCitation ? ['P1'] : []),
    ...(generation.trendCitation ? ['T1'] : []),
    ...generation.citations.map((_, index) => `K${index + 1}`),
  ]
  return refs.map(ref => resolveCreativeRef(generation, ref))
}

/** 审核经验编号，与写脚本提示词中的 [L1]、[L2]… 一致 */
export const reviewLessonRef = (index: number): string => `L${index + 1}`

/** 发布文案与 Hashtag 拼成一段，Hashtag 另起一段并以空格分隔 */
export function formatPublishText(publishCopy: string | null, hashtags: readonly string[]): string {
  return [publishCopy?.trim(), hashtags.join(' ')].filter(Boolean).join('\n\n')
}

export interface PublishCopyFormValues {
  publishCopy: string
  hashtags: string[]
}

export type PublishCopyRequestResult =
  { ok: true; value: UpdateVideoPublishCopyRequest } | { ok: false; error: string }

export function buildPublishCopyRequest(values: PublishCopyFormValues): PublishCopyRequestResult {
  const parsed = UpdateVideoPublishCopyRequestSchema.safeParse({
    publishCopy: values.publishCopy,
    hashtags: values.hashtags,
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  return { ok: false, error: parsed.error.issues[0]?.message ?? '发布文案不合法' }
}
