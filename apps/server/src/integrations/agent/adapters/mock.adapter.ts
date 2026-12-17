/**
 * @file Agent mock 适配器
 * @description 不调用外部服务：按提示词哈希生成确定性的视频脚本定向修改和完整草稿（含发布文案、Hashtag 与只引用提示词中出现的资料编号的创作依据）、采集资料、视频分析（产品、剧本、运镜、分镜，按 JSON Schema 中的 enum 输出所选补充维度，11 个内容标签）与入库评估，写出固定模板的 Remotion 画面代码；首页助手问答按问题关键词确定性地规划工具调用（可用工具取自 JSON Schema 中的 enum，与大模型 mock 共用规划规则），不再调用工具时返回固定说明与一条跳转建议（功能页取自 JSON Schema 中的 enum）；爆款内容、分版位用户画像与爆款规律总结读取调用方 JSON Schema 中的 enum（版位、依据链接）生成合法的确定性输出（每个版位一条链接形态正确、带 10 个以上中文内容标签的内容）；企业画像取提示词中的官网生成固定的工业设备企业画像；产品三视图设定图与角色设定图各生成一张确定性的横向纯色占位 PNG（角色设定图的颜色随幂等键变化）；素材拓展为前几个既不需实拍也不缺事实的分镜各建议一张场景参考图，生图返回按画幅比例的确定性纯色 PNG（继续优化时颜色随基础图与修改说明变化）。用于本地开发与测试。
 */
import { createHash } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import { dirname } from 'path'
import {
  AspectProminence,
  AssistantActionType,
  detectSocialPlacement,
  IntelSourceType,
  KnowledgeAssessmentRecommendation,
  PersonaConfidence,
  SOCIAL_PLACEMENT_PLATFORM,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSource,
} from '@knowframe/shared'
import { encodeSolidPng } from '@utils/image.util'
import type { EngineInfo, ImageAsset } from '../../integration.types'
import { planMockToolCalls } from '../../mock-tool-planner'
import type {
  AgentCapability,
  AgentPort,
  AnalyzeVideoInput,
  AssessKnowledgeInput,
  AssessKnowledgeResult,
  AuthorVideoCompositionInput,
  CollectIntelInput,
  CollectIntelResult,
  DraftVideoScriptInput,
  DraftVideoScriptResult,
  GenerateCharacterSheetInput,
  GenerateCharacterSheetResult,
  GenerateMaterialImageInput,
  GenerateMaterialImageResult,
  GenerateProductViewsInput,
  GenerateProductViewsResult,
  ProposedMaterialNeed,
  ProposeMaterialNeedsInput,
  ProposeMaterialNeedsResult,
  StructuredOutputResult,
  StructuredTaskInput,
} from '../agent.port'

const digestOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 8)

const MOCK_PLACEMENT_URLS: Record<SocialPlacement, (id: string) => string> = {
  [SocialPlacement.YOUTUBE_SHORTS]: id => `https://www.youtube.com/shorts/${id}`,
  [SocialPlacement.YOUTUBE_VIDEO]: id => `https://www.youtube.com/watch?v=${id}`,
  // TikTok 视频 id 是纯数字
  [SocialPlacement.TIKTOK_FEED]: id => `https://www.tiktok.com/@mock/video/${parseInt(id, 16)}`,
  [SocialPlacement.INSTAGRAM_REELS]: id => `https://www.instagram.com/reel/${id}/`,
  [SocialPlacement.INSTAGRAM_POST]: id => `https://www.instagram.com/p/${id}/`,
  [SocialPlacement.FACEBOOK_REELS]: id => `https://www.facebook.com/reel/${id}`,
  [SocialPlacement.FACEBOOK_VIDEO]: id => `https://www.facebook.com/watch/?v=${id}`,
}

/** 图文帖没有时长 */
const MOCK_DURATIONS: Record<SocialPlacement, number | null> = {
  [SocialPlacement.YOUTUBE_SHORTS]: 30,
  [SocialPlacement.YOUTUBE_VIDEO]: 480,
  [SocialPlacement.TIKTOK_FEED]: 20,
  [SocialPlacement.INSTAGRAM_REELS]: 15,
  [SocialPlacement.INSTAGRAM_POST]: null,
  [SocialPlacement.FACEBOOK_REELS]: 20,
  [SocialPlacement.FACEBOOK_VIDEO]: 180,
}

const MOCK_MATERIAL_NEEDS = 3
const MOCK_MATERIAL_SIZES: Record<string, [number, number]> = {
  '9:16': [72, 128],
  '16:9': [128, 72],
  '1:1': [96, 96],
}

const MOCK_CONTENT_TAGS = [
  '产品测评',
  '使用前后对比',
  '居家场景',
  '性价比',
  '痛点直击',
  '结果前置钩子',
  '真人出镜',
  '竖屏特写',
  '轻松幽默',
  '真实分享',
  '生活技巧',
]

const MOCK_ANALYSIS_TAGS = [
  '日用好物',
  '痛点引入',
  '提问式开场',
  '大字幕',
  '真人演示',
  '产品特写',
  '快节奏剪辑',
  '竖屏',
  '年轻用户',
  '一键操作',
  '行动引导',
]

const MOCK_ACCOUNT_URLS: Record<SocialPlatform, string> = {
  [SocialPlatform.TIKTOK]: 'https://www.tiktok.com/@mock',
  [SocialPlatform.YOUTUBE]: 'https://www.youtube.com/@mock',
  [SocialPlatform.FACEBOOK]: 'https://www.facebook.com/mock',
  [SocialPlatform.INSTAGRAM]: 'https://www.instagram.com/mock/',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isSocialPlacement = (value: string): value is SocialPlacement => value in MOCK_PLACEMENT_URLS

/** 读取 JSON Schema 中某个属性路径上的 enum 取值 */
function schemaNodeAt(schema: unknown, path: readonly string[]): Record<string, unknown> | null {
  let node: unknown = schema
  for (const key of path) node = isRecord(node) ? node[key] : undefined
  return isRecord(node) ? node : null
}

export function schemaEnumAt(schema: unknown, path: readonly string[]): string[] {
  const values = schemaNodeAt(schema, path)?.enum
  return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string') : []
}

/** 读取 brief.json 中的 title 与 shots，按时间轴显示字幕的最小 Remotion 组件 */
const MOCK_COMPOSITION = `import { AbsoluteFill, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'

type Shot = { startSec: number; endSec: number; visual: string; caption: string }
type Props = { title: string; shots: Shot[] }

const Caption = ({ text }: { text: string }) => {
  const frame = useCurrentFrame()
  const opacity = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 80 }}>
      <div style={{ opacity, color: 'white', fontSize: 56, fontWeight: 700, textAlign: 'center' }}>{text}</div>
    </AbsoluteFill>
  )
}

export const Video = ({ title, shots }: Props) => {
  const { fps } = useVideoConfig()
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(160deg, #1e3a8a, #7c3aed)' }}>
      {shots.map((shot, index) => (
        <Sequence
          key={index}
          from={Math.round(shot.startSec * fps)}
          durationInFrames={Math.max(1, Math.round((shot.endSec - shot.startSec) * fps))}
        >
          <Caption text={shot.caption || title} />
        </Sequence>
      ))}
    </AbsoluteFill>
  )
}
`

export class MockAgentAdapter implements AgentPort {
  readonly engine: EngineInfo = { id: 'mock', label: '本地模拟 Agent（确定性输出）' }

  engineOf(_capability: AgentCapability): EngineInfo {
    return this.engine
  }

  async draftVideoScript(input: DraftVideoScriptInput): Promise<DraftVideoScriptResult> {
    const digest = digestOf(input.prompt)
    // 定向任务只模拟被选中的镜头，其他全局字段用 null 指示沿用原稿。
    for (const field of ['captions', 'visuals'] as const) {
      const selected = schemaNodeAt(input.outputSchema, ['properties', field, 'properties'])
      if (!selected) continue
      const script = field === 'captions'
      const changes = Object.fromEntries(
        Object.keys(selected).map(ref => [
          ref,
          script
            ? `模拟字幕 ${ref}（${digest}）`
            : `模拟运镜 ${ref}：从中景慢推至特写（${digest}）`,
        ]),
      )
      return {
        draft: script
          ? { title: null, script: null, publishCopy: null, captions: changes }
          : { videoPrompt: null, negativePrompt: null, visuals: changes },
        engine: this.engine.id,
        durationMs: 0,
      }
    }
    const seconds = input.chapterDurationSec
    if (seconds)
      return {
        draft: {
          shots: Array.from({ length: 4 }, (_, i) => ({
            startSec: Math.round((seconds * i) / 4),
            endSec: Math.round((seconds * (i + 1)) / 4),
            visual: '模拟章节画面 ' + digest + ' ' + (i + 1),
            caption: '镜头 ' + (i + 1),
          })),
        },
        engine: this.engine.id,
        durationMs: 0,
      }
    // 分段时长由调用方按设定时长规范化，这里只给出相对顺序
    return {
      draft: {
        title: `模拟脚本 ${digest}`,
        imageDescription: input.image ? `参考图片（${input.image.extension}）` : '',
        script: `第 1 镜展示开场钩子\n第 2 镜突出核心卖点\n第 3 镜给出行动引导（${digest}）`,
        shots: [
          {
            startSec: 0,
            endSec: 1,
            visual: '主体特写，镜头缓慢推进',
            caption: '开场钩子',
          },
          { startSec: 1, endSec: 2, visual: '展示核心卖点', caption: '核心卖点' },
          { startSec: 2, endSec: 3, visual: '品牌收尾画面', caption: '立即了解' },
        ],
        videoPrompt: `Close-up product shot, slow push-in, soft light, mock ${digest}`,
        negativePrompt: 'blurry, watermark',
        publishCopy: `模拟发布文案：开场钩子、核心卖点、行动引导（${digest}）`,
        hashtags: ['#mock', `#mock${digest}`],
        creativeBasis: {
          hookPattern: '痛点提问',
          rationale: `模拟创作依据（${digest}）`,
          // 只引用提示词中实际出现的资料编号，便于端到端检查引用链路
          refs: ['P1', 'T1', 'K1'].filter(ref => input.prompt.includes(`[${ref}]`)),
        },
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  async authorVideoComposition(input: AuthorVideoCompositionInput): Promise<void> {
    await mkdir(dirname(input.targetFile), { recursive: true })
    await writeFile(input.targetFile, MOCK_COMPOSITION, 'utf8')
  }

  async collectIntel(input: CollectIntelInput): Promise<CollectIntelResult> {
    const digest = digestOf(input.prompt)
    const types = Object.values(IntelSourceType)
    const documents = types.slice(0, Math.max(1, input.maxItems)).map((sourceType, index) => ({
      url: `https://example.com/mock/${digest}/${sourceType}`,
      sourceName: '模拟来源',
      title: `模拟资料 ${digest}-${index + 1}`,
      content: `这是 mock Agent 按采集要求（${digest}）生成的第 ${index + 1} 篇${sourceType}资料正文。`,
      sourceType,
      publishedAt: '2026-01-01T00:00:00.000Z',
    }))
    return { documents, engine: this.engine.id, durationMs: 0 }
  }

  /** 补充维度取自 schema 中 aspect 的 enum（即分析时选择的维度），突出程度按顺序轮换；角色识图 schema 返回确定性的外观与服装描述 */
  async analyzeVideo(input: AnalyzeVideoInput): Promise<StructuredOutputResult> {
    const digest = digestOf(input.prompt)
    if (
      schemaNodeAt(input.outputSchema, ['properties', 'appearance']) &&
      schemaNodeAt(input.outputSchema, ['properties', 'wardrobe'])
    ) {
      return {
        output: {
          appearance: `模拟提取外观（${digest}，共 ${input.frames.length} 张参考图）：三十岁左右，短发利落，神态沉稳`,
          wardrobe: `模拟提取服装（${digest}）：深蓝色工装外套，内搭浅色衬衫`,
        },
        engine: this.engine.id,
        durationMs: 0,
      }
    }
    const aspectPath = ['properties', 'aspects', 'items', 'properties', 'aspect']
    const prominences = [AspectProminence.HIGH, AspectProminence.MEDIUM, AspectProminence.LOW]
    const aspects = schemaEnumAt(input.outputSchema, aspectPath).map((aspect, index) => ({
      aspect,
      prominence: prominences[index % prominences.length],
      summary: `模拟 ${aspect} 维度分析（${digest}）`,
      points: [`${aspect} 要点一`, `${aspect} 要点二`],
    }))
    return {
      output: {
        summary: `模拟分析 ${digest}：共查看 ${input.frames.length} 张关键帧`,
        product: {
          present: true,
          name: '模拟产品',
          category: '日用小家电',
          sellingPoints: ['一键操作', '小巧便携'],
          presentation: '第 3 秒起真人手持演示核心功能',
          scenarios: '居家与办公桌面',
          audience: '短视频平台的年轻用户',
        },
        script: {
          theme: '用一个日常痛点引出产品',
          hook: { description: '开场直接抛出问题', techniques: ['提问式开场', '大字幕'] },
          structure: [
            { startSec: 0, endSec: 3, purpose: '开场钩子', description: '提出痛点' },
            { startSec: 3, endSec: 8, purpose: '卖点', description: '展示核心功能' },
            { startSec: 8, endSec: 10, purpose: '行动引导', description: '引导关注' },
          ],
          copywriting: '短句口播，先问后答（根据字幕推断）',
          callToAction: '关注账号了解更多',
        },
        cameraWork: {
          summary: '以固定机位为主，卖点段落用缓推特写强调产品',
          shooting: '手机竖屏拍摄，固定机位配合手持特写',
          techniques: [
            { name: '固定机位', usage: '开场与结尾的人物镜头，保证口播稳定' },
            { name: '推镜', usage: '卖点段落从中景推到产品特写，引导视线' },
          ],
        },
        aspects,
        storyboard: {
          shots: [
            {
              startSec: 0,
              endSec: 3,
              shotSize: '近景',
              camera: '固定',
              visual: '人物皱眉面对问题',
              caption: '你是不是也遇到过？',
              transition: '硬切',
            },
            {
              startSec: 3,
              endSec: 8,
              shotSize: '特写',
              camera: '推',
              visual: '手持产品演示功能',
              caption: '一键搞定',
              transition: '硬切',
            },
            {
              startSec: 8,
              endSec: 10,
              shotSize: '中景',
              camera: '固定',
              visual: '人物面对镜头微笑',
              caption: '关注我',
              transition: null,
            },
          ],
          style: '竖屏、主体居中、字幕在上方安全区',
          audio: '轻快背景音乐配口播',
          pacing: '平均 2–3 秒一个镜头',
        },
        tags: MOCK_ANALYSIS_TAGS,
        takeaways: ['前 3 秒抛出问题', '字幕放在安全区'],
        risks: [],
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  async assessKnowledgeCandidate(input: AssessKnowledgeInput): Promise<AssessKnowledgeResult> {
    const digest = digestOf(input.prompt)
    const score = 60 + (parseInt(digest.slice(0, 2), 16) % 40)
    return {
      recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
      score,
      reasons: [`mock 评估（${digest}）：内容完整、来源可追溯`],
      suggestedTitle: null,
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  /** 每个版位（取自 schema 中 placement 的 enum）一条内容，链接符合该版位的形态，部分互动数据为 null */
  async collectSocialVideos(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const item = ['properties', 'videos', 'items', 'properties']
    const placements = schemaEnumAt(input.outputSchema, [...item, 'placement']).filter(
      isSocialPlacement,
    )
    const videos = placements.map(placement => {
      const digest = digestOf(`${input.prompt}|${placement}`)
      const platform = SOCIAL_PLACEMENT_PLATFORM[placement]
      return {
        placement,
        url: MOCK_PLACEMENT_URLS[placement](digest),
        accountName: `mock_${platform}`,
        accountUrl: MOCK_ACCOUNT_URLS[platform],
        title: `模拟爆款内容 ${digest}`,
        description: `mock Agent 为 ${placement} 生成的爆款内容（${digest}）`,
        publishedAt: '2026-01-01T00:00:00.000Z',
        durationSec: MOCK_DURATIONS[placement],
        hookSummary: `开头 3 秒直接展示使用前后对比（${placement}）`,
        hashtags: ['#mock', `#${platform}`],
        contentTags: MOCK_CONTENT_TAGS,
        views: 1000 + parseInt(digest.slice(0, 4), 16),
        likes: 100 + parseInt(digest.slice(4, 6), 16),
        comments: null,
        shares: null,
        sampleComments: ['模拟评论：看起来不错', '模拟评论：哪里可以买到？'],
        popularityReason: '模拟原因：开头直接展示产品效果',
        dataSource: SocialVideoSource.SEARCH,
      }
    })
    return { output: { videos }, engine: this.engine.id, durationMs: 0 }
  }

  /** 依据取自 JSON Schema 中允许的内容链接，按首条链接识别版位，置信度固定为 low */
  async inferAudiencePersona(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const digest = digestOf(input.prompt)
    const urls = schemaEnumAt(input.outputSchema, [
      'properties',
      'evidence',
      'items',
      'properties',
      'url',
    ])
    const placement = (urls[0] && detectSocialPlacement(urls[0])) ?? '未知版位'
    return {
      output: {
        summary: `模拟用户画像（${placement}，${digest}）：关注产品效果与价格的年轻用户`,
        ageRange: '18–34 岁（推断）',
        genderSkew: '无法判断',
        regions: [],
        languages: ['英语'],
        interests: ['产品测评', '生活方式'],
        painPoints: ['担心价格偏高'],
        contentPreferences: ['开头直接展示效果的短视频'],
        hookPatterns: [`${placement}：开头直接展示使用效果`],
        pacingPreferences: [`${placement}：节奏紧凑，2–3 秒一个画面`],
        tone: '轻松、真实',
        confidence: PersonaConfidence.LOW,
        evidence: urls.slice(0, 3).map(url => ({ url, note: '模拟依据：评论多在询问价格' })),
        caveats: ['mock 输出，仅用于本地开发'],
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  /** 依据与版位说明取自 JSON Schema 中允许的内容链接与版位 */
  async summarizeSocialTrends(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const digest = digestOf(input.prompt)
    const urls = schemaEnumAt(input.outputSchema, [
      'properties',
      'evidence',
      'items',
      'properties',
      'url',
    ])
    const placements = schemaEnumAt(input.outputSchema, [
      'properties',
      'placementNotes',
      'items',
      'properties',
      'placement',
    ])
    return {
      output: {
        summary: `模拟爆款规律总结（${digest}）：效果对比与真实测评类内容表现最好`,
        topicDirections: ['使用前后对比', '真实测评'],
        hookPatterns: ['开头 3 秒展示结果画面'],
        copywritingTips: ['标题直接写出痛点'],
        hashtagSuggestions: ['#mock'],
        postingTimeObservations: ['模拟观察：晚间发布的内容互动更高'],
        placementNotes: placements.map(placement => ({
          placement,
          note: `模拟说明：${placement} 以短平快的效果展示为主`,
        })),
        evidence: urls.slice(0, 3).map(url => ({ url, note: '模拟依据：效果对比带来高互动' })),
        caveats: ['mock 输出，仅用于本地开发'],
        confidence: PersonaConfidence.LOW,
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  /**
   * 首页助手的结构化工具循环：可调用的工具取自 JSON Schema 中 toolCalls.items.properties.name 的 enum（maxItems 为 0 表示本步不能再调用工具），
   * 已完成的步数与已调用的工具从提示词中的“【第 N 步】”“【工具结果】name”标记识别，按问题关键词确定性地选择工具；不再调用工具时给出固定说明与一条跳转建议（功能页取自 section 的 enum）。
   */
  async answerAssistant(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const question = /## 用户的问题\n([\s\S]*?)(?:\n\n|$)/.exec(input.prompt)?.[1]?.trim() ?? ''
    const toolCallsSchema = schemaNodeAt(input.outputSchema, ['properties', 'toolCalls'])
    const available =
      toolCallsSchema?.maxItems === 0
        ? []
        : schemaEnumAt(input.outputSchema, [
            'properties',
            'toolCalls',
            'items',
            'properties',
            'name',
          ])
    const called = [...input.prompt.matchAll(/【工具结果】([a-z_]+)/g)].map(match => match[1] ?? '')
    const planned = planMockToolCalls({
      question,
      completedSteps: [...input.prompt.matchAll(/【第 \d+ 步】/g)].length,
      available: new Set(available),
      called: new Set(called),
    })
    if (planned.length > 0) {
      return {
        output: {
          reply: '',
          toolCalls: planned.map(call => ({
            name: call.name,
            arguments: JSON.stringify(call.args),
          })),
          actions: [],
        },
        engine: this.engine.id,
        durationMs: 0,
      }
    }

    const [section] = schemaEnumAt(input.outputSchema, [
      'properties',
      'actions',
      'items',
      'properties',
      'section',
    ])
    const digest = digestOf(question)
    const reply =
      called.length > 0
        ? `这是本地模拟 Agent 的回答（${digest}）：已依次调用 ${called.join(' → ')}，结果见上方工具轨迹；需要确认的操作请点击卡片或回复“确认执行”。`
        : `这是本地模拟 Agent 的回答（${digest}）。本轮没有需要查询的数据；配置 AGENT_PROVIDER=mastra 后可获得真实诊断与推理。`
    return {
      output: {
        reply,
        toolCalls: [],
        actions: section
          ? [{ type: AssistantActionType.NAVIGATE, section, label: '查看相关页面' }]
          : [],
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  /** 一张横向的纯色占位 PNG（模拟三视图设定图），颜色由产品说明与修改意见的哈希决定 */
  async generateProductViews(
    input: GenerateProductViewsInput,
  ): Promise<GenerateProductViewsResult> {
    const digest = digestOf(`${input.productDescription}|${input.note ?? ''}`)
    const rgb = [0, 2, 4].map(offset => parseInt(digest.slice(offset, offset + 2), 16)) as [
      number,
      number,
      number,
    ]
    const image: ImageAsset = { bytes: encodeSolidPng(192, 64, rgb), extension: 'png' }
    return { image, engine: this.engine.id, durationMs: 0 }
  }

  /** 一张横向的纯色占位 PNG（模拟角色设定图），颜色由角色说明、修改意见与幂等键的哈希决定，每一轮生成的图片不同 */
  async generateCharacterSheet(
    input: GenerateCharacterSheetInput,
  ): Promise<GenerateCharacterSheetResult> {
    const digest = digestOf(
      `${input.characterDescription}|${input.note ?? ''}|${input.idempotencyKey}`,
    )
    const rgb = [0, 2, 4].map(offset => parseInt(digest.slice(offset, offset + 2), 16)) as [
      number,
      number,
      number,
    ]
    const image: ImageAsset = { bytes: encodeSolidPng(192, 96, rgb), extension: 'png' }
    return { image, engine: this.engine.id, durationMs: 0 }
  }

  /** 为前几个既不需实拍、也不缺事实的分镜各建议一张场景参考图，名称避开已有参考图 */
  async proposeMaterialNeeds(
    input: ProposeMaterialNeedsInput,
  ): Promise<ProposeMaterialNeedsResult> {
    const taken = new Set(input.existingReferenceNames)
    const items: ProposedMaterialNeed[] = []
    for (const shot of input.shots) {
      if (items.length >= Math.min(input.maxItems, MOCK_MATERIAL_NEEDS)) break
      if (shot.liveFootage || shot.missingFacts) continue
      let name = `场景参考${shot.index + 1}`
      for (let n = 2; taken.has(name); n++) name = `场景参考${shot.index + 1}-${n}`
      taken.add(name)
      const visual = shot.visual.trim().slice(0, 200)
      items.push({
        shotIndexes: [shot.index],
        purpose: `镜头 ${shot.index + 1} 的场景与氛围参考`,
        prompt: visual ? `模拟画面参考：${visual}` : `镜头 ${shot.index + 1} 的画面参考`,
        name,
      })
    }
    return { items, engine: this.engine.id, durationMs: 0 }
  }

  /** 按画幅比例的纯色占位 PNG，颜色由提示词与画幅（继续优化时再加上基础图与修改说明）的哈希决定 */
  async generateMaterialImage(
    input: GenerateMaterialImageInput,
  ): Promise<GenerateMaterialImageResult> {
    const refine = input.refine
      ? `|${createHash('sha256').update(input.refine.baseImage.bytes).digest('hex')}|${input.refine.instruction}`
      : ''
    const digest = digestOf(`${input.prompt}|${input.aspectRatio}${refine}`)
    const rgb = [0, 2, 4].map(offset => parseInt(digest.slice(offset, offset + 2), 16)) as [
      number,
      number,
      number,
    ]
    const [width, height] = MOCK_MATERIAL_SIZES[input.aspectRatio] ?? [96, 96]
    const image: ImageAsset = { bytes: encodeSolidPng(width, height, rgb), extension: 'png' }
    return { image, engine: this.engine.id, durationMs: 0 }
  }

  /** 官网取自提示词中的“官网：”一行，依据为官网首页；置信度固定为 low */
  async profileEnterprise(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const digest = digestOf(input.prompt)
    const website = /^官网：(\S+)$/m.exec(input.prompt)?.[1] ?? 'https://example.com/'
    const host = URL.canParse(website) ? new URL(website).hostname : 'example.com'
    return {
      output: {
        name: `模拟企业（${host}）`,
        summary: `mock Agent 根据官网生成的企业画像（${digest}）：工业设备制造商`,
        industry: '工业设备制造',
        products: [
          { name: '模拟控制阀', category: '控制阀', description: '用于流量与压力调节' },
          { name: '模拟闸阀', category: '闸阀', description: '用于管线切断' },
        ],
        applications: ['油气', '化工'],
        targetCustomers: ['工程公司采购', '工厂设备负责人'],
        sellingPoints: ['按项目要求选型与测试'],
        markets: ['全球'],
        keywords: ['control valve', 'gate valve', 'industrial valve', '阀门'],
        hashtags: ['#valve', '#industrialvalve'],
        wantedContent: ['工厂生产与质检过程', '产品剖面与工作原理演示'],
        excludedContent: ['家装水管 DIY'],
        confidence: PersonaConfidence.LOW,
        evidence: [{ url: website, note: '模拟依据：官网首页' }],
      },
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  /** 按提示词中“- [I序号] 分组=…”的问题行分组，每个出现两次以上的分组归纳一条经验，引用该组全部问题 */
  async summarizeReviewLessons(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    const digest = digestOf(input.prompt)
    const groups = new Map<string, string[]>()
    for (const match of input.prompt.matchAll(/^- \[(I\d+)\] 分组=(\w+)/gm)) {
      const [, ref = '', group = ''] = match
      groups.set(group, [...(groups.get(group) ?? []), ref])
    }
    const lessons = [...groups]
      .filter(([, refs]) => refs.length >= 2)
      .map(([group, refs]) => ({
        title: `模拟经验：${group}`,
        rule: `mock：${group} 类问题在近期审核中出现 ${refs.length} 次，交付前逐条核对（${digest}）`,
        group,
        issueRefs: refs,
      }))
    return { output: { lessons }, engine: this.engine.id, durationMs: 0 }
  }
}
