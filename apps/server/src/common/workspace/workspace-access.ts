/**
 * @file 工作空间访问范围
 * @description 未配置密钥时沿用可信本机单管理员模式。启用后使用 Bearer 密钥摘要限定企业，空间头仅表示选择，不授予访问权限。
 */
import { createHash } from 'node:crypto'
import { HttpStatus } from '@nestjs/common'
import { z } from 'zod'
import { ErrorCode, WorkspaceIdSchema } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'

const AccessSchema = z.union([
  z.literal('*'),
  z.array(WorkspaceIdSchema.transform(id => id.toLowerCase())).min(1),
])
export type WorkspaceAccess = z.infer<typeof AccessSchema>
const KeysSchema = z
  .record(z.string().regex(/^[a-f0-9]{64}$/), AccessSchema)
  .refine(keys => Object.keys(keys).length > 0, '至少需要一个工作空间访问密钥摘要')

export const WorkspaceKeysSchema = z
  .string()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined || raw === '') return undefined
    try {
      const parsed = KeysSchema.safeParse(JSON.parse(raw))
      if (parsed.success) return parsed.data
    } catch {
      // 日志不得回显环境变量中的内容。
    }
    ctx.addIssue({ code: 'custom', message: '工作空间密钥配置格式错误，请核对摘要和企业 ID' })
    return z.NEVER
  })

// Vite 会在转发链末尾追加实际客户端。任何一跳来自外网都不能获得本机管理员权限。
export function assertLocalAccess(
  production: boolean,
  peer: string | undefined,
  forwarded?: string,
): void {
  const local = (address: string): boolean =>
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address.trim())
  if (
    production ||
    !peer ||
    !local(peer) ||
    (forwarded !== undefined && !forwarded.split(',').every(local))
  ) {
    throw new BusinessException(
      ErrorCode.WORKSPACE_ACCESS_DENIED,
      '请先在服务端配置工作空间访问密钥，再进行生产部署或网络访问',
      HttpStatus.FORBIDDEN,
    )
  }
}

export function workspaceAccess(
  keys: z.infer<typeof WorkspaceKeysSchema>,
  auth?: string,
): WorkspaceAccess {
  if (!keys) return '*'
  const token = /^Bearer ([^\s]+)$/i.exec(auth ?? '')?.[1]
  const grant = token && keys[createHash('sha256').update(token).digest('hex')]
  if (!grant)
    throw new BusinessException(
      ErrorCode.WORKSPACE_KEY_INVALID,
      '请输入有效的工作空间访问密钥',
      HttpStatus.UNAUTHORIZED,
    )
  return grant
}

export function forbiddenWorkspace(): BusinessException {
  return new BusinessException(
    ErrorCode.WORKSPACE_ACCESS_DENIED,
    '当前访问范围不允许此操作，请检查企业工作空间',
    HttpStatus.FORBIDDEN,
  )
}

export function selectWorkspace(requested: unknown, ids: readonly string[]): string {
  if (requested === undefined && ids.length === 1) return ids[0]!
  if (requested === undefined)
    throw BusinessException.invalidState(ids.length ? '请先选择企业工作空间' : '请先创建企业画像')
  const parsed = WorkspaceIdSchema.safeParse(requested)
  if (!parsed.success)
    throw new BusinessException(ErrorCode.VALIDATION_FAILED, '企业工作空间 ID 格式错误')
  const id = parsed.data.toLowerCase()
  if (!ids.includes(id)) throw forbiddenWorkspace()
  return id
}
