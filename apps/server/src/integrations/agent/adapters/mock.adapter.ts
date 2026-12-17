/**
 * @file Agent mock 适配器
 * @description 不调用外部服务：按输入提示词与幂等键的确定性摘要生成离线模拟结果，覆盖短视频脚本、Remotion 代码、情报采集、入库评估、生图占位 PNG 及委托 mock/ 子模块构造的各类结构化分析与问答输出。用于本地开发与测试。
 */
import { createHash } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import { dirname } from 'path'
import { IntelSourceType, KnowledgeAssessmentRecommendation } from '@knowframe/shared'
import type { EngineInfo } from '../../integration.types'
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
import {
  digestOf,
  MOCK_COMPOSITION,
  MOCK_MATERIAL_NEEDS,
  MOCK_MATERIAL_SIZES,
  schemaEnumAt,
  schemaNodeAt,
  solidPngFromDigest,
} from './mock/mock-agent-helpers'
import {
  buildMockAssistantReply,
  buildMockAudiencePersona,
  buildMockEnterpriseProfile,
  buildMockReviewLessons,
  buildMockSocialTrends,
  buildMockSocialVideos,
  buildMockVideoAnalysis,
} from './mock/mock-structured-outputs'

export { schemaEnumAt }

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
    if (seconds) {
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

  async analyzeVideo(input: AnalyzeVideoInput): Promise<StructuredOutputResult> {
    return { output: buildMockVideoAnalysis(input), engine: this.engine.id, durationMs: 0 }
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

  async collectSocialVideos(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockSocialVideos(input), engine: this.engine.id, durationMs: 0 }
  }

  async inferAudiencePersona(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockAudiencePersona(input), engine: this.engine.id, durationMs: 0 }
  }

  async summarizeSocialTrends(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockSocialTrends(input), engine: this.engine.id, durationMs: 0 }
  }

  async answerAssistant(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockAssistantReply(input), engine: this.engine.id, durationMs: 0 }
  }

  async generateProductViews(
    input: GenerateProductViewsInput,
  ): Promise<GenerateProductViewsResult> {
    const digest = digestOf(`${input.productDescription}|${input.note ?? ''}`)
    return { image: solidPngFromDigest(digest, 192, 64), engine: this.engine.id, durationMs: 0 }
  }

  async generateCharacterSheet(
    input: GenerateCharacterSheetInput,
  ): Promise<GenerateCharacterSheetResult> {
    const digest = digestOf(
      `${input.characterDescription}|${input.note ?? ''}|${input.idempotencyKey}`,
    )
    return { image: solidPngFromDigest(digest, 192, 96), engine: this.engine.id, durationMs: 0 }
  }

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

  async generateMaterialImage(
    input: GenerateMaterialImageInput,
  ): Promise<GenerateMaterialImageResult> {
    const refine = input.refine
      ? `|${createHash('sha256').update(input.refine.baseImage.bytes).digest('hex')}|${input.refine.instruction}`
      : ''
    const digest = digestOf(`${input.prompt}|${input.aspectRatio}${refine}`)
    const [width, height] = MOCK_MATERIAL_SIZES[input.aspectRatio] ?? [96, 96]
    return {
      image: solidPngFromDigest(digest, width, height),
      engine: this.engine.id,
      durationMs: 0,
    }
  }

  async profileEnterprise(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockEnterpriseProfile(input), engine: this.engine.id, durationMs: 0 }
  }

  async summarizeReviewLessons(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return { output: buildMockReviewLessons(input), engine: this.engine.id, durationMs: 0 }
  }
}
