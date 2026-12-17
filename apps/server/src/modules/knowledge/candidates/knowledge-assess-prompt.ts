/**
 * @file 入库评估提示词
 * @description 把入库候选（来源、标题、地址、正文与来源对象的 bot 评分表）组织为交给 Agent 的中文评估要求，分版位行业用户画像、爆款规律总结、企业画像与审核经验另附针对该来源的评估要点；纯函数，正文过长时截断。返回格式由 Agent 适配器约束，这里只描述评估对象与标准。
 */
import {
  KnowledgeCandidateSource,
  SCORECARD_VERDICT_LABELS,
  type Scorecard,
} from '@knowframe/shared'

/** 交给 Agent 的正文上限，超出部分截断，避免长文拖慢评估 */
export const ASSESS_CONTENT_MAX_CHARS = 6000
/** 评分表中最多列出的问题数 */
export const ASSESS_MAX_ISSUES = 10

export interface AssessPromptInput {
  source: KnowledgeCandidateSource
  title: string
  sourceUrl: string | null
  category: string | null
  content: string
  scorecard: Scorecard | null
}

const SOURCE_LABELS: Record<KnowledgeCandidateSource, string> = {
  [KnowledgeCandidateSource.INTEL]: '情报采集资料',
  [KnowledgeCandidateSource.VIDEO_ANALYSIS]: '参考/竞品视频分析结论',
  [KnowledgeCandidateSource.AUDIENCE_PERSONA]: 'Agent 推断的分版位行业用户画像（非平台统计数据）',
  [KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY]:
    '爆款内容采集批次的爆款规律总结（Agent 根据所列视频归纳）',
  [KnowledgeCandidateSource.ENTERPRISE_PROFILE]:
    '企业画像（Agent 阅读企业官网生成，经人工确认或编辑）',
  [KnowledgeCandidateSource.VIDEO_REVIEW]:
    '审核经验（Agent 从同一企业近期视频脚本生成前审核的问题归纳）',
}

const SOURCE_GUIDANCE: Partial<Record<KnowledgeCandidateSource, readonly string[]>> = {
  [KnowledgeCandidateSource.AUDIENCE_PERSONA]: [
    '- 这是 Agent 从某个版位（如 TikTok 信息流、Instagram Reels）爆款内容的评论与互动推断的分版位行业用户画像，不是平台统计数据；正文把推断写成确定的统计数字时视为编造。',
    '- 画像应明确对应的版位、目标市场与语言，痛点、钩子偏好、节奏与形式偏好、沟通语气等结论要有正文列出的证据支撑。',
    '- 判断画像能否直接指导该版位短视频脚本的选题、开场钩子、节奏与语气；空泛、可套用到任何行业的描述不要入库。',
  ],
  [KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY]: [
    '- 这是对一批爆款视频的规律总结（爆款选题、前 3 秒钩子、高频内容标签、文案 Hashtag、发布时段、版位观察）。',
    '- 逐项判断结论是否都能在正文所列视频中找到依据；出现所列视频之外的数据、账号或结论视为编造。',
    '- 判断总结能否直接用于短视频选题与脚本编写（例如可照着写的钩子句式、可复用的选题方向），只有套话的总结不要入库。',
  ],
  [KnowledgeCandidateSource.ENTERPRISE_PROFILE]: [
    '- 这是企业自身的画像（产品、应用场景、目标客户、卖点、想要与不想要的内容），供策划短视频与筛选爆款内容使用。',
    '- 判断产品、场景与卖点是否具体到能指导选题与脚本；只有“品质可靠、服务优质”之类套话的画像不要入库。',
    '- 正文注明内容经过人工编辑时，以人工内容为准，不要因为与官网措辞不同而判为编造。',
  ],
  [KnowledgeCandidateSource.VIDEO_REVIEW]: [
    '- 这是从多次生成前审核中反复出现的问题归纳的写稿经验，入库后会注入写脚本提示词，要求写稿时遵守。',
    '- 判断规则是否具体、可在写稿时直接执行，并且确实由正文列出的问题支撑；只有“注意质量”“保持一致”之类套话的经验不要入库。',
    '- 规则只能约束写法与素材要求，不能引入新的产品事实、参数或承诺；出现具体事实时视为不适合入库。',
  ],
}

export function truncateContent(content: string, maxChars = ASSESS_CONTENT_MAX_CHARS): string {
  return content.length > maxChars ? `${content.slice(0, maxChars)}…` : content
}

function scorecardSection(scorecard: Scorecard | null): string[] {
  if (!scorecard) return ['## bot 校验结果', '', '无（该内容没有 bot 评分表）。']
  const issues = scorecard.issues.slice(0, ASSESS_MAX_ISSUES)
  return [
    '## bot 校验结果',
    '',
    '以下评分表针对该内容所属的整批采集或整条分析，问题定位中的序号指批次内的资料序号。',
    '',
    `- 结论：${SCORECARD_VERDICT_LABELS[scorecard.verdict]}（${scorecard.verdict}），总分 ${scorecard.score}/100`,
    `- 总结：${scorecard.summary || '无'}`,
    ...(issues.length === 0
      ? ['- 问题：无']
      : [
          '- 问题：',
          ...issues.map(
            (issue, index) =>
              `  ${index + 1}. [${issue.severity}] ${issue.type}：${issue.description}${issue.ref ? `（定位：${issue.ref}）` : ''}`,
          ),
        ]),
  ]
}

function sourceGuidanceSection(source: KnowledgeCandidateSource): string[] {
  const guidance = SOURCE_GUIDANCE[source]
  return guidance ? ['## 该来源的评估要点', '', ...guidance, ''] : []
}

export function buildKnowledgeAssessPrompt(input: AssessPromptInput): string {
  const content = truncateContent(input.content)
  const truncated = content.length < input.content.length
  return [
    '你是 KnowFrame 知识库的入库评估员。请判断下面这条内容能否写入知识库，供后续短视频策划与制作检索引用。',
    '',
    '## 待评估内容',
    '',
    `- 来源类型：${SOURCE_LABELS[input.source]}${input.category ? `（分类：${input.category}）` : ''}`,
    `- 标题：${input.title}`,
    `- 来源地址：${input.sourceUrl ?? '无'}`,
    `- 正文（共 ${input.content.length} 字${truncated ? `，只展示前 ${ASSESS_CONTENT_MAX_CHARS} 字` : ''}）：`,
    '',
    '<正文>',
    content,
    '</正文>',
    '',
    ...scorecardSection(input.scorecard),
    '',
    '## 评估标准',
    '',
    '1. 事实准确：内容陈述的是可核实的事实，有可追溯的出处，没有明显错误、夸大或自相矛盾；来源不明或疑似伪造的内容不要入库。',
    '2. 对短视频制作有用：能为选题、脚本、卖点、画面或投放提供具体参考，而不是空泛的套话。',
    '3. 不是重复、广告或垃圾内容：纯营销软文、导航页、目录页、乱码或与主题无关的内容不要入库。',
    '4. 时效性：内容是否过时；过时但仍有参考价值时可以入库，并在理由中说明。',
    '',
    ...sourceGuidanceSection(input.source),
    '## 输出要求',
    '',
    '- recommendation：可以入库为 accept，否则为 reject。',
    '- score：0–100 的入库价值分。',
    '- reasons：1–10 条简短理由，逐条对应上面的评估标准，不要编造正文中没有的事实。',
    '- suggestedTitle：原标题不能准确概括内容时给出更好的标题（不超过 200 字），否则为 null。',
  ].join('\n')
}
