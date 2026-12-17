/**
 * @file 企业工作空间媒体链接
 * @description 图片、视频标签无法附带工作空间头。只给当前空间的本地文件路径签发限时只读地址，不把访问密钥写入 URL；支持配置持久化签名密钥供进程重启与多实例共享验签，未配置时回退进程内随机密钥。
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { WorkspaceIdSchema } from '@knowframe/shared'
import { z } from 'zod'
import { currentWorkspaceId } from './workspace-context'

export const WORKSPACE_MEDIA_SECRET_MIN_LENGTH = 32

export const WorkspaceMediaSecretSchema = z
  .string()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined || raw === '') return undefined
    const trimmed = raw.trim()
    if (trimmed.length < WORKSPACE_MEDIA_SECRET_MIN_LENGTH || /\s/.test(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: `WORKSPACE_MEDIA_SECRET 至少需要 ${WORKSPACE_MEDIA_SECRET_MIN_LENGTH} 个不含空白的字符`,
      })
      return z.NEVER
    }
    return trimmed
  })

let signingKey: Buffer = randomBytes(32)
const HOUR_MS = 60 * 60 * 1000

/** 由基础设施模块在启动时注入配置；留空时重新生成进程内随机密钥 */
export function configureWorkspaceMediaSecret(secret: string | undefined): void {
  signingKey = secret
    ? createHash('sha256').update(`knowframe-media-v1:${secret}`).digest()
    : randomBytes(32)
}

function signature(path: string, workspace: string, expires: string): string {
  return createHmac('sha256', signingKey)
    .update(JSON.stringify([path, workspace, expires]))
    .digest('hex')
}

export function workspaceMediaUrl(path: string): string {
  const workspaceId = currentWorkspaceId()
  if (!workspaceId) return path
  // 同一小时内轮询任务应得到同一地址，避免播放器反复从头加载。
  const expires = String((Math.floor(Date.now() / HOUR_MS) + 4) * HOUR_MS)
  const proof = signature(path, workspaceId, expires)
  return path + '?' + new URLSearchParams({ workspaceId, expires, proof }).toString()
}

export function mediaWorkspace(path: string, query: Record<string, unknown>): string | undefined {
  if (!/\/(?:image|media)$/.test(path)) return
  const { workspaceId, expires, proof } = query
  const id = WorkspaceIdSchema.safeParse(workspaceId)
  if (
    !id.success ||
    typeof expires !== 'string' ||
    !/^\d{13}$/.test(expires) ||
    Number(expires) <= Date.now()
  )
    return
  if (typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) return
  const expected = signature(path, id.data, expires)
  return timingSafeEqual(Buffer.from(proof), Buffer.from(expected)) ? id.data : undefined
}
