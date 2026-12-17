/**
 * @file Agent mock 适配器通用常量与辅助函数
 * @description 提供确定性 SHA-256 短摘要、JSON Schema 路径枚举提取、社媒版位模拟链接与时长映射、纯色 PNG 编码与最小 Remotion 组件模板。
 */
import { createHash } from 'crypto'
import { SocialPlacement, SocialPlatform } from '@knowframe/shared'
import { encodeSolidPng } from '@utils/image.util'
import type { ImageAsset } from '../../../integration.types'

export const digestOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 8)

export const MOCK_PLACEMENT_URLS: Record<SocialPlacement, (id: string) => string> = {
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
export const MOCK_DURATIONS: Record<SocialPlacement, number | null> = {
  [SocialPlacement.YOUTUBE_SHORTS]: 30,
  [SocialPlacement.YOUTUBE_VIDEO]: 480,
  [SocialPlacement.TIKTOK_FEED]: 20,
  [SocialPlacement.INSTAGRAM_REELS]: 15,
  [SocialPlacement.INSTAGRAM_POST]: null,
  [SocialPlacement.FACEBOOK_REELS]: 20,
  [SocialPlacement.FACEBOOK_VIDEO]: 180,
}

export const MOCK_MATERIAL_NEEDS = 3
export const MOCK_MATERIAL_SIZES: Record<string, [number, number]> = {
  '9:16': [72, 128],
  '16:9': [128, 72],
  '1:1': [96, 96],
}

export const MOCK_CONTENT_TAGS = [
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

export const MOCK_ANALYSIS_TAGS = [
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

export const MOCK_ACCOUNT_URLS: Record<SocialPlatform, string> = {
  [SocialPlatform.TIKTOK]: 'https://www.tiktok.com/@mock',
  [SocialPlatform.YOUTUBE]: 'https://www.youtube.com/@mock',
  [SocialPlatform.FACEBOOK]: 'https://www.facebook.com/mock',
  [SocialPlatform.INSTAGRAM]: 'https://www.instagram.com/mock/',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isSocialPlacement = (value: string): value is SocialPlacement =>
  value in MOCK_PLACEMENT_URLS

/** 读取 JSON Schema 中某个属性路径上的节点 */
export function schemaNodeAt(
  schema: unknown,
  path: readonly string[],
): Record<string, unknown> | null {
  let node: unknown = schema
  for (const key of path) node = isRecord(node) ? node[key] : undefined
  return isRecord(node) ? node : null
}

/** 读取 JSON Schema 中某个属性路径上的 enum 取值 */
export function schemaEnumAt(schema: unknown, path: readonly string[]): string[] {
  const values = schemaNodeAt(schema, path)?.enum
  return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string') : []
}

export function solidPngFromDigest(digest: string, width: number, height: number): ImageAsset {
  const rgb = [0, 2, 4].map(offset => parseInt(digest.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ]
  return { bytes: encodeSolidPng(width, height, rgb), extension: 'png' }
}

/** 读取 brief.json 中的 title 与 shots，按时间轴显示字幕的最小 Remotion 组件 */
export const MOCK_COMPOSITION = `import { AbsoluteFill, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'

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
