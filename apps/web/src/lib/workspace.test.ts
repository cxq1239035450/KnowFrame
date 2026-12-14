/**
 * @file 企业工作空间会话与请求测试
 * @description 使用模拟标签页验证首次选择、请求头、旧请求隔离、缓存命名、未认证和切换密钥，不访问真实业务接口。
 */
import {
  EnterpriseProfileStatus,
  WORKSPACE_HEADER,
  type WorkspaceDirectory,
} from '@knowframe/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'

const A = {
  id: '00000000-0000-4000-8000-000000000001',
  name: '企业 A',
  status: EnterpriseProfileStatus.COMPLETED,
}
const B = {
  id: '00000000-0000-4000-8000-000000000002',
  name: '企业 B',
  status: EnterpriseProfileStatus.GENERATING,
}
const both: WorkspaceDirectory = { canCreate: true, items: [A, B] }
const records = new Map<string, string>()
const replace = vi.fn()
const fetchStub = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.resetModules()
  const storage: Storage = {
    get length() {
      return records.size
    },
    key: (index: number) => [...records.keys()][index] ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
    getItem: (key: string) => records.get(key) ?? null,
    removeItem: (key: string) => records.delete(key),
    clear: () => records.clear(),
  }
  vi.stubGlobal('sessionStorage', storage)
  vi.stubGlobal('window', { location: { replace } })
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockImplementation(async () => Response.json({ code: 200, data: null }))
})

afterEach(() => {
  records.clear()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('空目录或首次多企业不提交业务请求，允许获取目录和新建企业', async () => {
  const { bindWorkspace, currentWorkspaceId } = await import('./workspace')
  const { request } = await import('./request')
  bindWorkspace({ ...both, items: [] })
  expect(currentWorkspaceId()).toBeUndefined()
  bindWorkspace(both)
  expect(currentWorkspaceId()).toBeUndefined()
  await expect(request('/knowledge-entries', { schema: z.null() })).rejects.toThrow('请先选择')
  expect(fetchStub).not.toHaveBeenCalled()
  await request('/workspaces', { schema: z.null() })
  await request('/enterprise-profiles', { method: 'POST', body: {}, schema: z.null() })
  expect(fetchStub).toHaveBeenCalledTimes(2)
  for (const [, init] of fetchStub.mock.calls)
    expect(new Headers(init?.headers).has(WORKSPACE_HEADER)).toBe(false)
})

it('单企业自动绑定，后续目录排序与标签页外部写入都不能重定向当前空间的请求', async () => {
  const { bindWorkspace, currentWorkspaceId } = await import('./workspace')
  const { request } = await import('./request')
  bindWorkspace({ ...both, items: [A] })
  sessionStorage.setItem('knowframe.active-workspace', B.id)
  bindWorkspace({ ...both, items: [B, A] })
  expect(currentWorkspaceId()).toBe(A.id)
  for (const options of [
    {},
    { method: 'POST', body: { text: '输入' } } as const,
    { method: 'POST', body: new FormData() } as const,
  ])
    await request('/video-generations', { schema: z.null(), ...options })
  expect(fetchStub.mock.calls.every(([, init]) => init?.cache === 'no-store')).toBe(true)
  const headers = fetchStub.mock.calls.map(([, init]) => new Headers(init?.headers))
  expect(headers.map(item => item.get(WORKSPACE_HEADER))).toEqual([A.id, A.id, A.id])
  expect(headers[1]?.get('content-type')).toBe('application/json')
  expect(headers[2]?.has('content-type')).toBe(false)
})

it('切换后拒绝旧回调继续提交，重载后仅使用新空间的页签、图谱偏好和通知状态', async () => {
  const old = await import('./workspace')
  old.bindWorkspace({ ...both, items: [A] })
  const keys = [
    'knowframe.page-tabs',
    'knowframe.knowledge-graph.prefs-v1',
    'knowframe.task-notifications',
  ]
  const previous = keys.map(old.workspaceStorageKey)
  old.enterWorkspace(B.id, '/knowledge?tab=graph')
  expect(replace).toHaveBeenCalledWith('/knowledge?tab=graph')
  expect(old.currentWorkspaceId()).toBe(A.id)
  expect(() => old.workspaceHeaders('/video-generations', 'POST')).toThrow('正在切换')
  vi.resetModules()
  const next = await import('./workspace')
  next.bindWorkspace(both)
  expect(next.currentWorkspaceId()).toBe(B.id)
  for (const key of keys) expect(previous).not.toContain(next.workspaceStorageKey(key))
})

it('已删除或无权限的企业不会自动落到剩余企业', async () => {
  sessionStorage.setItem('knowframe.active-workspace', A.id)
  const scope = await import('./workspace')
  scope.bindWorkspace({ canCreate: false, items: [B] })
  expect(scope.currentWorkspaceId()).toBeUndefined()
})

it('访问密钥使用 Bearer 请求头，退出只清除应用相关会话，保留同域无关数据', async () => {
  const first = await import('./workspace')
  first.changeWorkspaceAccess('test-key')
  vi.resetModules()
  const scope = await import('./workspace')
  const { request } = await import('./request')
  scope.bindWorkspace({ ...both, items: [A] })
  await request('/workspaces', { schema: z.null() })
  await request('/knowledge-entries', { schema: z.null() })
  expect(fetchStub.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: 'Bearer test-key' })
  expect(fetchStub.mock.calls[1]?.[1]?.headers).toEqual({
    Authorization: 'Bearer test-key',
    [WORKSPACE_HEADER]: A.id,
  })
  sessionStorage.setItem(scope.workspaceStorageKey('knowframe.page-tabs'), 'tab')
  for (const prefix of ['video-brief', 'video-production', 'video-edit']) {
    sessionStorage.setItem('knowframe.' + prefix + ':' + A.id + ':g1', 'draft')
  }
  sessionStorage.setItem('other', 'preserved')
  scope.changeWorkspaceAccess()
  expect([...records]).toEqual([['other', 'preserved']])
})

it('目录返回 401 时移除失效密钥，不触发重复重定向', async () => {
  sessionStorage.setItem('knowframe.workspace-access', 'expired')
  const { request } = await import('./request')
  fetchStub.mockResolvedValueOnce(Response.json({}, { status: 401 }))
  await expect(request('/workspaces', { schema: z.null() })).rejects.toMatchObject({ status: 401 })
  expect(records.has('knowframe.workspace-access')).toBe(false)
  expect(replace).not.toHaveBeenCalled()
})

it('已登录的业务请求失去权限时清理会话并关闭当前页面，拒绝继续发起业务请求', async () => {
  sessionStorage.setItem('knowframe.workspace-access', 'expired')
  const scope = await import('./workspace')
  scope.bindWorkspace({ ...both, items: [A] })
  const { request } = await import('./request')
  fetchStub.mockResolvedValueOnce(Response.json({}, { status: 401 }))
  await expect(request('/knowledge-entries', { schema: z.null() })).rejects.toMatchObject({
    status: 401,
  })
  expect(records.size).toBe(0)
  expect(replace).toHaveBeenCalledWith('/')
  await expect(request('/knowledge-entries', { schema: z.null() })).rejects.toThrow('正在切换')
  expect(fetchStub).toHaveBeenCalledTimes(1)
})

it('浏览器禁用了会话存储时，返回 401 仍能正确识别为需要登录', async () => {
  vi.stubGlobal('sessionStorage', undefined)
  const { request } = await import('./request')
  fetchStub.mockResolvedValueOnce(Response.json({}, { status: 401 }))
  await expect(request('/workspaces', { schema: z.null() })).rejects.toMatchObject({ status: 401 })
})

it('业务请求返回 403 后目录失效，便于入口立即核对当前工作空间的访问权限', async () => {
  const { WORKSPACE_DIRECTORY_KEY } = await import('./workspace')
  const { queryClient } = await import('./query-client')
  const { request } = await import('./request')
  const scope = await import('./workspace')
  scope.bindWorkspace({ ...both, items: [A] })
  queryClient.setQueryData(WORKSPACE_DIRECTORY_KEY, both)
  fetchStub.mockResolvedValueOnce(Response.json({}, { status: 403 }))
  await expect(
    queryClient.fetchQuery({
      queryKey: ['knowledge-entries'],
      queryFn: () => request('/knowledge-entries', { schema: z.null() }),
    }),
  ).rejects.toMatchObject({ status: 403 })
  expect(queryClient.getQueryState(WORKSPACE_DIRECTORY_KEY)?.isInvalidated).toBe(true)
  expect(fetchStub).toHaveBeenCalledTimes(1)
  queryClient.clear()
})
