/**
 * @file Remotion 任务说明与提示词
 * @description 纯函数：把渲染输入转换为写入任务目录的 brief.json、服务端维护的入口文件（index.ts、Root.tsx），以及交给 Agent 编写 Video.tsx 的提示词；不读写文件、不调用 Agent。
 */
import {
  VIDEO_ASPECT_DIMENSIONS,
  type VideoAspectRatio,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import type { RenderClipInput, RenderPlatformBrief } from './video-renderer'
import { VideoRenderError } from './video-render.error'

export const REMOTION_FPS = 30
export const REMOTION_COMPOSITION_ID = 'SocialVideo'
/** 修复提示词只附带报错末尾，避免把整段构建日志塞进提示词 */
export const REPAIR_ERROR_LIMIT = 3000

export interface RemotionBriefShot {
  startSec: number
  endSec: number
  visual: string
  caption: string
  /** public 目录中该镜头使用的画面图片文件名；没有镜头图片时为 null */
  image: string | null
}

export interface RemotionBrief {
  clips?: { shotIndex: number; filename: string }[]
  title: string
  durationSec: number
  fps: number
  durationInFrames: number
  width: number
  height: number
  aspectRatio: VideoAspectRatio
  shots: RemotionBriefShot[]
  videoPrompt: string
  negativePrompt: string
  /** public 目录中参考图片的文件名，没有参考图时为 null */
  image: string | null
  platform: RenderPlatformBrief | null
  language: { id: string; label: string } | null
}

export interface ServerOwnedFile {
  /** 相对任务目录的文件名 */
  name: string
  content: string
}

/** 镜头图片写入 public 目录时的文件名，与 shotImages 一一对应 */
export function shotImageFiles(input: Pick<RenderClipInput, 'shotImages'>): string[] {
  return (input.shotImages ?? []).map((image, index) => `shot-image-${index}.${image.extension}`)
}

/** 生成片段写入 public 目录时的文件名 */
export function clipFileName(shotIndex: number): string {
  return shotIndex === WHOLE_VIDEO_SHOT_INDEX ? 'clip-whole.mp4' : `clip-${shotIndex}.mp4`
}

export function buildRemotionBrief(input: RenderClipInput): RemotionBrief {
  const dims = VIDEO_ASPECT_DIMENSIONS[input.aspectRatio] as
    (typeof VIDEO_ASPECT_DIMENSIONS)[VideoAspectRatio] | undefined
  if (!dims) throw new VideoRenderError(`不支持的画幅：${input.aspectRatio}`)
  if (!Number.isFinite(input.durationSec) || input.durationSec <= 0) {
    throw new VideoRenderError(`无效的视频时长：${input.durationSec}`)
  }
  const imageFiles = shotImageFiles(input)
  return {
    ...(input.clips?.length
      ? {
          clips: input.clips.map(clip => ({
            shotIndex: clip.shotIndex,
            filename: clipFileName(clip.shotIndex),
          })),
        }
      : {}),
    title: input.title,
    durationSec: input.durationSec,
    fps: REMOTION_FPS,
    durationInFrames: Math.round(input.durationSec * REMOTION_FPS),
    width: dims.width,
    height: dims.height,
    aspectRatio: input.aspectRatio,
    shots: input.shots.map((shot, index) => ({
      startSec: shot.startSec,
      endSec: shot.endSec,
      visual: shot.visual,
      caption: shot.caption,
      image: imageFiles.length ? (imageFiles[index % imageFiles.length] ?? null) : null,
    })),
    videoPrompt: input.videoPrompt,
    negativePrompt: input.negativePrompt ?? '',
    image: input.image ? `input.${input.image.extension}` : null,
    platform: input.platform ? { ...input.platform } : null,
    language: input.language ? { id: input.language.id, label: input.language.label } : null,
  }
}

export interface AuthoringPromptInput {
  /** 任务目录相对 Remotion 项目根目录的路径，例如 jobs/<jobKey> */
  jobDirRel: string
  brief: RemotionBrief
  /** 上一次渲染的报错；有值时追加修复要求 */
  repairError?: string
}

export function buildAuthoringPrompt({
  jobDirRel,
  brief,
  repairError,
}: AuthoringPromptInput): string {
  const dir = jobDirRel.replaceAll('\\', '/').replace(/\/+$/, '')
  const safeZoneInstruction = brief.platform?.safeZone
    ? `标题、字幕和主体必须避开平台安全区遮挡：${brief.platform.safeZone}`
    : '标题、字幕和主体必须避开 brief.platform.safeZone 或常见移动端顶部、底部与右侧界面遮挡区域。'

  const viewInstruction = brief.shots.some(shot => shot.image)
    ? `每段 shot 的 \`image\` 是人工提供的产品图片或参考图（位于 \`${dir}/public/\`），该段画面必须以 \`staticFile(shot.image)\` + \`<Img>\` 展示这张图片作为主体（可做缓推、平移、光效等动画），不要臆造产品外观。`
    : ''
  const imageInstruction = brief.image
    ? `当前任务已提供参考图 \`${brief.image}\`（位于 \`${dir}/public/${brief.image}\`），请使用 \`staticFile(props.image)\`（即 \`staticFile('${brief.image}')\`）配合 Remotion \`<Img>\` 展示。`
    : '当前任务没有参考图（`brief.image` 为 `null`），请使用纯 CSS/SVG 动态背景构建画面。'

  const lines = [
    '你正在当前 Remotion 项目中为一条短视频编写 React/Remotion 画面代码。请严格遵循以下要求：',
    '',
    '1. 技能遵循：先加载并遵循 Remotion 技能 `remotion-best-practices` → `remotion-markup`（多场景严格按其 multi-scene 指南组织，文字与版式按其 video layout 规则设计）；字幕呈现与节奏参考 `remotion-captions`。',
    `2. 文件边界：只允许在 \`${dir}/\` 目录内新建或修改文件；必须编写 \`${dir}/Video.tsx\` 并使用 \`export const Video\` 导出主组件，props 类型与 \`${dir}/brief.json\` 字段一致；严禁修改 \`${dir}/index.ts\`、\`${dir}/Root.tsx\`、\`${dir}/brief.json\`，严禁修改 \`${dir}/\` 以外的任何文件。`,
    `3. 依赖与素材：只能使用已安装的 \`remotion\` 与 \`react\`；严禁安装任何依赖，严禁联网加载字体或外部素材。有 \`image\` 时使用 \`staticFile(brief.image)\` + \`<Img>\`（参考图），没有时使用纯 CSS/SVG 动态背景。${imageInstruction}${viewInstruction}`,
    `4. 时间轴与动画：每段 \`shots\` 必须使用 \`<Sequence>\` 或 \`<Series>\` 精确对应 \`startSec\`–\`endSec\`（按 fps=${brief.fps} 换算为帧，总时长 ${brief.durationSec} 秒 / ${brief.durationInFrames} 帧），该段 \`caption\` 在其时间内清晰可见；${safeZoneInstruction} 所有动画必须使用 \`useCurrentFrame\` + \`interpolate\`/\`spring\` 驱动，禁止使用 CSS \`transition\`/\`animation\` 与 \`Math.random\`。`,
    '5. 风格与禁区：画面风格依据 `brief.videoPrompt`，并避开 `brief.negativePrompt` 中描述的元素（`negativePrompt` 是写给 AI 视频模型的画面素材要求，其中关于文字、字幕、水印的条目不适用于本组件：`title` 与每段 `caption` 仍必须渲染）；不要添加任何音频；不要启动 Studio，不要运行渲染或其它终端命令；完成后只回复 `DONE`。',
    '',
    '以下为本次任务的完整 brief.json 内容：',
    '```json',
    JSON.stringify(brief, null, 2),
    '```',
  ]

  if (repairError) {
    const truncated = repairError.trim().slice(-REPAIR_ERROR_LIMIT)
    lines.push(
      '',
      '【上一次渲染失败，需要修复】',
      `上一次 Remotion 渲染失败，请仅修复 \`${dir}/\` 内的代码（不得修改 \`${dir}/index.ts\`、\`${dir}/Root.tsx\`、\`${dir}/brief.json\` 或该目录外任何文件），完成后只回复 \`DONE\`。`,
      '报错信息如下：',
      '```',
      truncated,
      '```',
    )
  }

  return lines.join('\n')
}

/** 入口文件由服务端维护，Agent 编写完成后会重新写入，防止被改动 */
export function buildServerOwnedFiles(brief: RemotionBrief): ServerOwnedFile[] {
  const indexTs = [
    '/** @file 渲染入口 @description 注册本次任务的固定根组件。 */',
    "import { registerRoot } from 'remotion';",
    "import { Root } from './Root';",
    '',
    'registerRoot(Root);',
    '',
  ].join('\n')
  const rootTsx = [
    '/** @file 渲染根组件 @description 从快照读取本次成片的尺寸、时长和输入。 */',
    "import type { ComponentType } from 'react';",
    "import { Composition } from 'remotion';",
    "import brief from './brief.json';",
    "import { Video } from './Video';",
    '',
    'export const Root = () => {',
    '  return (',
    '    <Composition',
    `      id="${REMOTION_COMPOSITION_ID}"`,
    '      component={Video as unknown as ComponentType<Record<string, unknown>>}',
    '      width={brief.width}',
    '      height={brief.height}',
    '      fps={brief.fps}',
    '      durationInFrames={brief.durationInFrames}',
    '      defaultProps={brief as Record<string, unknown>}',
    '    />',
    '  );',
    '};',
    '',
  ].join('\n')
  return [
    { name: 'brief.json', content: `${JSON.stringify(brief, null, 2)}\n` },
    { name: 'index.ts', content: indexTs },
    { name: 'Root.tsx', content: rootTsx },
  ]
}
