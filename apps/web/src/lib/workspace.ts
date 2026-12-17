/**
 * @file 工作空间会话
 * @description 只在页面启动时绑定目录里的企业。换企业与换密钥都开启新页面，旧请求和在途的表单回调不能改投新空间。
 */
import { WORKSPACE_HEADER, WorkspaceIdSchema, type WorkspaceDirectory } from '@knowframe/shared'
import { z } from 'zod'

export const WORKSPACE_DIRECTORY_KEY = ['workspaces'] as const

const WORKSPACE_KEY = 'knowframe.active-workspace'
const ACCESS_KEY = 'knowframe.workspace-access'
const AccessKeySchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[\x21-\x7e]+$/)

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

const remembered = WorkspaceIdSchema.safeParse(read(WORKSPACE_KEY)).data
const access = AccessKeySchema.safeParse(read(ACCESS_KEY)).data
let boundId: string | undefined
let leaving = false

export const hasWorkspaceAccessKey = Boolean(access)

export function currentWorkspaceId(): string | undefined {
  return boundId
}

export function bindWorkspace({ items }: WorkspaceDirectory): void {
  if (boundId || leaving) return
  // 空间被移除时必须重新选择，不能自动落到另一个企业。
  const target = remembered
    ? items.find(item => item.id === remembered)
    : items.length === 1
      ? items[0]
      : undefined
  if (!target) return
  boundId = target.id
  try {
    sessionStorage.setItem(WORKSPACE_KEY, boundId)
  } catch {
    // 单企业可以在禁用存储的标签页内继续使用。
  }
}

export function workspaceStorageKey(key: string): string {
  return key + ':' + (boundId ?? 'unselected')
}

export function workspaceHeaders(path: string, method: string): Record<string, string> {
  if (leaving) throw new DOMException('正在切换工作空间', 'AbortError')
  const headers: Record<string, string> = {}
  if (access) headers.Authorization = 'Bearer ' + access
  if (
    (method === 'GET' && path === '/workspaces') ||
    (method === 'POST' && path === '/enterprise-profiles')
  )
    return headers
  if (!boundId) throw new Error('请先选择企业工作空间')
  headers[WORKSPACE_HEADER] = boundId
  return headers
}

function replacePage(path: string): void {
  leaving = true
  window.location.replace(path)
}

export function enterWorkspace(id: string, path: string): void {
  if (leaving || id === boundId) return
  sessionStorage.setItem(WORKSPACE_KEY, WorkspaceIdSchema.parse(id))
  replacePage(path)
}

export function forgetWorkspace(): void {
  if (leaving) return
  try {
    sessionStorage.removeItem(WORKSPACE_KEY)
    sessionStorage.removeItem(workspaceStorageKey('knowframe.page-tabs'))
  } catch {
    // 禁用存储时仍然退出已删除的空间。
  }
  replacePage('/enterprise')
}

export function clearWorkspaceAccess(): void {
  if (leaving) return
  try {
    sessionStorage.removeItem(ACCESS_KEY)
    sessionStorage.removeItem(WORKSPACE_KEY)
    // 退出时清除当前标签页中各企业的创作草稿，不影响同域其他应用。
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (
        key &&
        [
          'knowframe.page-tabs:',
          'knowframe.video-brief:',
          'knowframe.video-brief-chat:',
          'knowframe.video-edit:',
          'knowframe.video-production:',
        ].some(prefix => key.startsWith(prefix))
      )
        sessionStorage.removeItem(key)
    }
  } catch {
    // 无法访问浏览器存储时仍应展示登录界面。
  }
}

export function changeWorkspaceAccess(value?: string): void {
  if (leaving) return
  const key = value === undefined ? undefined : AccessKeySchema.parse(value)
  clearWorkspaceAccess()
  if (key) sessionStorage.setItem(ACCESS_KEY, key)
  replacePage('/')
}
