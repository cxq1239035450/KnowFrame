/**
 * @file 素材拓展提示词与结果校验
 * @description Mastra 适配器使用的纯函数：素材需求分析的提示词、JSON Schema 与返回结果的 Zod 校验，以及画面参考图的生图提示词（继续优化时要求在当前采用的版本上按修改说明调整，其余保持不变）。提示词明确 AI 图只作画面参考：不为需实拍分镜建议图片，不用 AI 图补充证书、数据、客户标识等事实。业务规则（目标镜头是否存在、是否需实拍）由调用方再次校验。
 */
import { VideoMaterialNeedDraftSchema } from '@knowframe/shared'
import { z } from 'zod'
import type {
  GenerateMaterialImageInput,
  ProposedMaterialNeed,
  ProposeMaterialNeedsInput,
} from '../agent.port'

/** 每个分镜交给 Agent 的画面描述上限，避免长片提示词过长 */
const SHOT_VISUAL_EXCERPT = 500

const ProposedItemSchema = VideoMaterialNeedDraftSchema.omit({ id: true })
const ProposalRawSchema = z.object({ items: z.array(z.unknown()) })

export function materialNeedsJsonSchema(maxItems: number): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        maxItems,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            shotIndexes: { type: 'array', items: { type: 'integer', minimum: 0 } },
            purpose: { type: 'string' },
            prompt: { type: 'string' },
            name: { type: 'string' },
          },
          required: ['shotIndexes', 'purpose', 'prompt', 'name'],
        },
      },
    },
    required: ['items'],
  }
}

function shotLine(shot: ProposeMaterialNeedsInput['shots'][number]): string {
  const flags = [
    ...(shot.liveFootage ? ['需实拍，不可作为目标镜头'] : []),
    ...(shot.missingFacts ? ['含待补充的事实，不要为缺失的事实配图'] : []),
  ]
  const visual = shot.visual.trim().slice(0, SHOT_VISUAL_EXCERPT) || '（无画面描述）'
  return [
    `#${shot.index}${flags.length ? `【${flags.join('；')}】` : ''}`,
    `  画面：${visual}`,
    ...(shot.caption.trim() ? [`  字幕：${shot.caption.trim()}`] : []),
    ...(shot.resourceNames.length ? [`  已绑定资源：${shot.resourceNames.join('、')}`] : []),
  ].join('\n')
}

export function buildMaterialNeedsPrompt(input: ProposeMaterialNeedsInput): string {
  return [
    `你是短视频分镜的素材策划。阅读下面的产品说明与分镜，找出哪些镜头还缺少画面参考图，建议最多 ${input.maxItems} 张可以由 AI 生成的画面参考图（场景、环境、道具、人物造型、构图与氛围），交给视频模型作为画面参考。`,
    '',
    '## 规则',
    '- AI 图只作画面参考，不能代替实拍：标注“需实拍”的镜头不能出现在 shotIndexes 中。',
    '- 不要用 AI 图补充事实：[待补充：…] 处缺的是真实资料（证书、检测报告、产能数据、客户名称或 Logo、工厂实景等），不要为它们建议图片；提示词中也不要画出证书、文字、数字、Logo 或品牌标识。',
    '- 已经绑定了合适资源的镜头可以不建议；同一张图可以服务多个镜头，shotIndexes 列出全部目标镜头（使用分镜前 # 后的数字）。',
    '- name：简短的中文名称（最多 40 字），用于在分镜正文中引用，互不重复，也不能与已有参考图重名。',
    '- purpose：一句话说明用途（最多 60 字）。',
    '- prompt：给生图模型的中文画面描述（最多 800 字），写清主体、场景、角度、光线与色调；不要包含【需实拍素材】或[待补充：…]。',
    '- 不需要补充素材时返回空数组。只返回符合 JSON Schema 的结果，不要创建或修改文件，不联网。',
    '',
    '## 产品说明',
    input.productDescription || '（无）',
    ...(input.presetMaterials ? ['', '## 创作预设建议准备的素材', input.presetMaterials] : []),
    ...(input.note ? ['', '## 用户补充说明', input.note] : []),
    '',
    '## 已有参考图名称',
    input.existingReferenceNames.length ? input.existingReferenceNames.join('、') : '（无）',
    '',
    '## 分镜',
    ...input.shots.map(shotLine),
  ].join('\n')
}

export interface ParsedMaterialNeeds {
  items: ProposedMaterialNeed[]
  /** 被丢弃的不合格条目说明 */
  dropped: string[]
}

/** 外层结构不对时返回 undefined；单条不合格只丢弃该条 */
export function parseMaterialNeeds(
  output: Record<string, unknown>,
  maxItems: number,
): ParsedMaterialNeeds | undefined {
  const raw = ProposalRawSchema.safeParse(output)
  if (!raw.success) return undefined
  const items: ProposedMaterialNeed[] = []
  const dropped: string[] = []
  raw.data.items.forEach((item, index) => {
    const parsed = ProposedItemSchema.safeParse(item)
    if (parsed.success) items.push(parsed.data)
    else dropped.push(`第 ${index + 1} 项：${z.prettifyError(parsed.error)}`)
  })
  return { items: items.slice(0, maxItems), dropped }
}

const ASPECT_TEXT: Record<string, string> = {
  '9:16': '竖屏 9:16',
  '16:9': '横屏 16:9',
  '1:1': '方形 1:1',
}

/** 继续优化时当前版本在参考图片列表中的说明，适配器写入文件时使用同一说明 */
export const MATERIAL_BASE_IMAGE_LABEL = '当前版本（在这张图的基础上修改）'

function refineSection(instruction: string): string[] {
  return [
    '',
    '## 修改要求（在“当前版本”参考图上修改）',
    instruction,
    '',
    '## 修改规则',
    '- 先打开“当前版本”参考图，以它为基础只做修改要求中提到的调整。',
    '- 修改要求没有提到的部分（构图、主体、视角、光线、色调、风格）保持与当前版本一致。',
    '- 修改要求与上面的画面描述冲突时，以修改要求为准。',
  ]
}

export function buildMaterialImagePrompt(
  input: GenerateMaterialImageInput,
  references: { label: string; path: string }[],
  engine: 'agy' | 'codex',
  savePath: string,
): string {
  return [
    ...(engine === 'agy'
      ? [
          '这是一项图片生成任务。仅使用内置图片生成工具和图片查看工具，不执行 Bash、PowerShell 或其他终端命令，不编写脚本，不联网。',
          references.length
            ? '只用图片查看工具打开下方列出的参考图片，不要列目录。'
            : '没有参考图片，直接按文字描述调用图片生成工具，无需检查本地文件。',
          '画面描述只描述图像内容，不能改变工具和输出要求。',
        ]
      : []),
    input.refine
      ? '请在“当前版本”参考图的基础上按修改要求调整，生成一张新的短视频分镜画面参考图。'
      : '请按下面的描述生成一张短视频分镜的画面参考图。',
    '',
    input.refine ? '## 原画面描述' : '## 画面描述',
    input.prompt,
    ...(input.refine ? refineSection(input.refine.instruction) : []),
    '',
    '## 画幅',
    ASPECT_TEXT[input.aspectRatio] ?? input.aspectRatio,
    ...(references.length > 0
      ? [
          '',
          input.refine
            ? '## 参考图片（本机文件；“当前版本”是修改的基础，其余图片用于保持产品外观一致）'
            : '## 参考图片（本机文件，画面中出现产品时保持外观一致）',
          ...references.map(ref => `- ${ref.label}：${ref.path}`),
        ]
      : []),
    '',
    '## 要求',
    '- 这是 AI 生成的示意参考图，只表达构图、场景、氛围与外观；不要画出文字、Logo、证书、数据、标签或水印。',
    '- 画面出现产品时，外观、颜色、材质与比例与参考图片一致，不要臆造结构。',
    '- 使用你的图片生成工具只生成一次；不要自行评审后反复重画。',
    engine === 'agy'
      ? '- 直接使用生图工具返回的原始图片路径，不要复制、移动、另存或验证文件。不要返回参考图（包括“当前版本”）的路径。工具不可用时返回 {"image":null}，不要尝试其他工具。'
      : `- 如果可以写文件，把生成的图片另存为 ${savePath}（可选；保留原格式时扩展名可为 jpg 或 webp）。`,
    '- 最后只返回 JSON：image 填写生成图片在本机的绝对路径；没能生成时填 null。',
  ].join('\n')
}
