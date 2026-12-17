/**
 * @file Agent mock 适配器结构化业务输出构造器
 * @description 为视频分析、社媒四平台爆款采集、用户画像推断、爆款规律总结、企业画像、首页助手工具循环与审核经验整理构造确定性的离线模拟返回结构。
 */
import {
  AspectProminence,
  AssistantActionType,
  detectSocialPlacement,
  PersonaConfidence,
  SOCIAL_PLACEMENT_PLATFORM,
  SocialVideoSource,
} from '@knowframe/shared'
import { planMockToolCalls } from '../../../mock-tool-planner'
import type { AnalyzeVideoInput, StructuredTaskInput } from '../../agent.port'
import {
  digestOf,
  isSocialPlacement,
  MOCK_ACCOUNT_URLS,
  MOCK_ANALYSIS_TAGS,
  MOCK_CONTENT_TAGS,
  MOCK_DURATIONS,
  MOCK_PLACEMENT_URLS,
  schemaEnumAt,
  schemaNodeAt,
} from './mock-agent-helpers'

export function buildMockVideoAnalysis(input: AnalyzeVideoInput): Record<string, unknown> {
  const digest = digestOf(input.prompt)
  if (
    schemaNodeAt(input.outputSchema, ['properties', 'appearance']) &&
    schemaNodeAt(input.outputSchema, ['properties', 'wardrobe'])
  ) {
    return {
      appearance: `模拟提取外观（${digest}，共 ${input.frames.length} 张参考图）：三十岁左右，短发利落，神态沉稳`,
      wardrobe: `模拟提取服装（${digest}）：深蓝色工装外套，内搭浅色衬衫`,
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
  }
}

export function buildMockSocialVideos(input: StructuredTaskInput): Record<string, unknown> {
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
  return { videos }
}

export function buildMockAudiencePersona(input: StructuredTaskInput): Record<string, unknown> {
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
  }
}

export function buildMockSocialTrends(input: StructuredTaskInput): Record<string, unknown> {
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
  }
}

export function buildMockAssistantReply(input: StructuredTaskInput): Record<string, unknown> {
  const question = /## 用户的问题\n([\s\S]*?)(?:\n\n|$)/.exec(input.prompt)?.[1]?.trim() ?? ''
  const toolCallsSchema = schemaNodeAt(input.outputSchema, ['properties', 'toolCalls'])
  const available =
    toolCallsSchema?.maxItems === 0
      ? []
      : schemaEnumAt(input.outputSchema, ['properties', 'toolCalls', 'items', 'properties', 'name'])
  const called = [...input.prompt.matchAll(/【工具结果】([a-z_]+)/g)].map(match => match[1] ?? '')
  const planned = planMockToolCalls({
    question,
    completedSteps: [...input.prompt.matchAll(/【第 \d+ 步】/g)].length,
    available: new Set(available),
    called: new Set(called),
  })
  if (planned.length > 0) {
    return {
      reply: '',
      toolCalls: planned.map(call => ({
        name: call.name,
        arguments: JSON.stringify(call.args),
      })),
      actions: [],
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
    reply,
    toolCalls: [],
    actions: section
      ? [{ type: AssistantActionType.NAVIGATE, section, label: '查看相关页面' }]
      : [],
  }
}

export function buildMockEnterpriseProfile(input: StructuredTaskInput): Record<string, unknown> {
  const digest = digestOf(input.prompt)
  const website = /^官网：(\S+)$/m.exec(input.prompt)?.[1] ?? 'https://example.com/'
  const host = URL.canParse(website) ? new URL(website).hostname : 'example.com'
  return {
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
  }
}

export function buildMockReviewLessons(input: StructuredTaskInput): Record<string, unknown> {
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
  return { lessons }
}
