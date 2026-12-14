/**
 * @file 业务流程跳转地址
 * @description 情报与知识链路中跨页面跳转的地址构造：采集结果（按批次过滤）、入库审批（按状态与来源筛选、打开候选）、知识条目深链（构造与解析）与带入脚本创作的创作文案；纯函数，页面与各功能共用，不读取任何数据。
 */
import {
  IntelCollectionKind,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  VIDEO_MAX_INPUT_TEXT,
} from '@knowframe/shared'

export const INTEL_URL = '/intel'
export const APPROVALS_URL = '/knowledge-approvals'
export const KNOWLEDGE_URL = '/knowledge'
export const ENTERPRISE_URL = '/enterprise'
export const VIDEO_STUDIO_URL = '/video-studio'

/** 脚本创作页一次性读取的创作文案参数，填入表单后由页面清除 */
export const SCRIPT_BRIEF_PARAM = 'brief'
/** 知识库页打开指定条目的参数 */
export const KNOWLEDGE_ENTRY_PARAM = 'entry'
export const KNOWLEDGE_ENTRY_TITLE_PARAM = 'entryTitle'
/** 情报结果按采集批次过滤的参数；collection 参数用于打开批次详情，二者分开 */
export const INTEL_BATCH_PARAM = 'batch'

function withQuery(path: string, entries: Record<string, string | undefined>): string {
  const params = new URLSearchParams()
  Object.entries(entries).forEach(([key, value]) => {
    if (value) params.set(key, value)
  })
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

export function intelTabUrl(tab: string, extra: Record<string, string | undefined> = {}): string {
  return withQuery(INTEL_URL, { tab, ...extra })
}

/** 采集批次的结果：热点资讯批次看资讯列表，爆款内容批次看内容列表，均只显示该批次 */
export function collectionResultsUrl(collection: {
  id: string
  kind: IntelCollectionKind
}): string {
  return intelTabUrl(collection.kind === IntelCollectionKind.NEWS ? 'news' : 'videos', {
    [INTEL_BATCH_PARAM]: collection.id,
  })
}

export interface ApprovalsLinkOptions {
  status?: KnowledgeCandidateStatus | 'all'
  source?: KnowledgeCandidateSource
  candidate?: string
}

export function approvalsUrl(options: ApprovalsLinkOptions = {}): string {
  return withQuery(APPROVALS_URL, {
    status: options.status,
    source: options.source,
    candidate: options.candidate,
  })
}

/**
 * 审批某个批次产生的候选：审批列表不能按批次筛选，只按状态与来源缩小范围；
 * 爆款内容批次同时产生用户画像与爆款规律总结两类候选，不限定来源
 */
export function collectionApprovalsUrl(collection: { kind: IntelCollectionKind }): string {
  return approvalsUrl({
    status: KnowledgeCandidateStatus.PENDING,
    source:
      collection.kind === IntelCollectionKind.NEWS ? KnowledgeCandidateSource.INTEL : undefined,
  })
}

export function knowledgeEntryUrl(entryId: string, title?: string): string {
  return withQuery(KNOWLEDGE_URL, {
    [KNOWLEDGE_ENTRY_PARAM]: entryId,
    [KNOWLEDGE_ENTRY_TITLE_PARAM]: title,
  })
}

/** 知识库页地址中要打开的条目；缺少标题时用通用标题，正文按条目编号读取 */
export function parseKnowledgeEntryLink(
  params: URLSearchParams,
): { id: string; title: string } | undefined {
  const id = params.get(KNOWLEDGE_ENTRY_PARAM)
  if (!id) return undefined
  return { id, title: params.get(KNOWLEDGE_ENTRY_TITLE_PARAM) || '知识条目' }
}

/** 带入脚本创作的文案在地址中传递，摘要截短以免地址过长 */
export const SCRIPT_BRIEF_SUMMARY_MAX = 300

export interface BriefSource {
  title: string
  content: string
  sourceName?: string
  sourceUrl?: string | null
}

/** 把一条资讯整理成创作文案：标题、摘要与来源，用户可以在表单中继续修改 */
export function buildScriptBrief(source: BriefSource): string {
  const summary = source.content.replace(/\s+/g, ' ').trim()
  const lines = [
    '参考下面的行业资讯，为我们的产品写一条短视频脚本，提炼观点，不照搬原文。',
    `资讯标题：${source.title.trim()}`,
  ]
  if (summary) {
    const clipped =
      summary.length > SCRIPT_BRIEF_SUMMARY_MAX
        ? `${summary.slice(0, SCRIPT_BRIEF_SUMMARY_MAX)}…`
        : summary
    lines.push(`资讯摘要：${clipped}`)
  }
  if (source.sourceUrl) {
    const name = source.sourceName ? `${source.sourceName} ` : ''
    lines.push(`来源：${name}${source.sourceUrl}`)
  }
  return lines.join('\n').slice(0, VIDEO_MAX_INPUT_TEXT)
}

export function scriptBriefUrl(brief: string): string {
  return withQuery(VIDEO_STUDIO_URL, { [SCRIPT_BRIEF_PARAM]: brief.slice(0, VIDEO_MAX_INPUT_TEXT) })
}
