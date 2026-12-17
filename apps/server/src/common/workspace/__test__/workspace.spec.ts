/**
 * @file 工作空间访问与请求上下文测试
 * @description 验证企业访问范围、并发请求隔离、媒体链接的时效及绑定范围，不依赖数据库。
 */
import { createHash } from 'node:crypto'
import {
  assertLocalAccess,
  selectWorkspace,
  workspaceAccess,
  WorkspaceKeysSchema,
} from '../workspace-access'
import {
  currentWorkspaceId,
  isCreatingWorkspace,
  runCreatingWorkspace,
  runInWorkspace,
} from '../workspace-context'
import {
  configureWorkspaceMediaSecret,
  mediaWorkspace,
  workspaceMediaUrl,
  WorkspaceMediaSecretSchema,
} from '../workspace-media'

const A = '878a06ae-b004-447d-9987-2efc6f8b770a'
const B = '3ab8ab23-8782-49e1-9b85-e49b1a51d3a1'
const hash = (token: string): string => createHash('sha256').update(token).digest('hex')

describe('企业访问范围', () => {
  it('无密钥的管理权限只开放给本地开发，生产和通过开发代理转发的网络请求均拒绝', () => {
    expect(() => assertLocalAccess(false, '::1')).not.toThrow()
    expect(() => assertLocalAccess(false, '::ffff:127.0.0.1', '127.0.0.1')).not.toThrow()
    expect(() => assertLocalAccess(true, '127.0.0.1')).toThrow()
    expect(() => assertLocalAccess(false, '192.168.1.50', '127.0.0.1')).toThrow()
    expect(() => assertLocalAccess(false, '127.0.0.1', '127.0.0.1,192.168.1.50')).toThrow()
    expect(() => assertLocalAccess(false, undefined)).toThrow()
  })

  it('可信本机模式可管理，启用密钥时按摘要授权，不能用密钥摘要直接访问', () => {
    const keys = WorkspaceKeysSchema.parse(
      JSON.stringify({ [hash('admin')]: '*', [hash('staff')]: [A.toUpperCase()] }),
    )
    expect(workspaceAccess(WorkspaceKeysSchema.parse(''))).toBe('*')
    expect(workspaceAccess(keys, 'Bearer admin')).toBe('*')
    expect(workspaceAccess(keys, 'Bearer staff')).toEqual([A])
    for (const auth of [undefined, 'Bearer unknown', 'Basic admin', 'Bearer ' + hash('staff')]) {
      expect(() => workspaceAccess(keys, auth)).toThrow(
        expect.objectContaining({ status: 401, errorCode: 'WORKSPACE_KEY_INVALID' }),
      )
    }
  })

  it.each([
    '{}',
    'null',
    ' ',
    '{"raw":"*"}',
    JSON.stringify({ [hash('x')]: [] }),
    JSON.stringify({ [hash('x')]: ['invalid'] }),
  ])('错配时拒绝启动，不回退到管理员模式（%s）', raw => {
    expect(WorkspaceKeysSchema.safeParse(raw).success).toBe(false)
  })

  it('仅有一个可访问企业时可省略选择，多个企业或空目录不猜测归属', () => {
    expect(selectWorkspace(undefined, [A])).toBe(A)
    expect(selectWorkspace(B.toUpperCase(), [A, B])).toBe(B)
    expect(() => selectWorkspace(undefined, [])).toThrow(expect.objectContaining({ status: 409 }))
    expect(() => selectWorkspace(undefined, [A, B])).toThrow(
      expect.objectContaining({ status: 409 }),
    )
    expect(() => selectWorkspace('bad', [A])).toThrow(expect.objectContaining({ status: 400 }))
    expect(() => selectWorkspace(B, [A])).toThrow(
      expect.objectContaining({ status: 403, errorCode: 'WORKSPACE_ACCESS_DENIED' }),
    )
  })

  it('并发异步链和嵌套的创建上下文彼此独立', async () => {
    const ids = [A, B, A, B]
    const results = await Promise.all(
      ids.map(id =>
        runInWorkspace(id, async () => {
          await runCreatingWorkspace(async () => {
            await Promise.resolve()
            expect(isCreatingWorkspace()).toBe(true)
            expect(currentWorkspaceId()).toBeUndefined()
          })
          expect(isCreatingWorkspace()).toBe(false)
          return currentWorkspaceId()
        }),
      ),
    )
    expect(results).toEqual(ids)
    expect(currentWorkspaceId()).toBeUndefined()
  })
})

describe('媒体预览', () => {
  afterEach(() => {
    configureWorkspaceMediaSecret(undefined)
    jest.useRealTimers()
  })
  it('只允许原企业、资源路径和有效时间，轮询可复用链接', () => {
    const path = '/api/v1/video-renders/' + A + '/media'
    jest.useFakeTimers({ now: new Date('2026-01-01T10:01:00Z') })
    const signed = runInWorkspace(A, () => workspaceMediaUrl(path))
    const query = Object.fromEntries(new URL(signed, 'http://localhost').searchParams)
    jest.advanceTimersByTime(3000)
    expect(runInWorkspace(A, () => workspaceMediaUrl(path))).toEqual(signed)
    expect(mediaWorkspace(path, query)).toBe(A)
    expect(mediaWorkspace(path.replace(A, B), query)).toBeUndefined()
    expect(mediaWorkspace(path, { ...query, workspaceId: B })).toBeUndefined()
    expect(mediaWorkspace(path, { ...query, proof: 'invalid' })).toBeUndefined()
    expect(mediaWorkspace(path, { ...query, expires: '2000000000000' })).toBeUndefined()
    expect(mediaWorkspace('/api/v1/workspaces', query)).toBeUndefined()
    jest.setSystemTime(Number(query.expires))
    expect(mediaWorkspace(path, query)).toBeUndefined()
  })

  it('配置持久化媒体签名密钥后跨重启或多实例共享验签，切换密钥后旧链接失效', () => {
    expect(WorkspaceMediaSecretSchema.parse('')).toBeUndefined()
    expect(WorkspaceMediaSecretSchema.safeParse('short-secret').success).toBe(false)
    expect(
      WorkspaceMediaSecretSchema.safeParse('secret with spaces 12345678901234567890').success,
    ).toBe(false)

    const secretA = WorkspaceMediaSecretSchema.parse('kf_media_secret_instance_shared_key_01')
    const secretB = WorkspaceMediaSecretSchema.parse('kf_media_secret_instance_shared_key_02')
    const path = '/api/v1/video-renders/' + A + '/media'
    jest.useFakeTimers({ now: new Date('2026-01-01T10:01:00Z') })

    configureWorkspaceMediaSecret(secretA)
    const signedOnNode1 = runInWorkspace(A, () => workspaceMediaUrl(path))
    const query = Object.fromEntries(new URL(signedOnNode1, 'http://localhost').searchParams)

    // 模拟另一实例或重启后重新加载同一密钥
    configureWorkspaceMediaSecret(undefined)
    expect(mediaWorkspace(path, query)).toBeUndefined()
    configureWorkspaceMediaSecret(secretA)
    expect(mediaWorkspace(path, query)).toBe(A)

    // 轮换为新密钥后旧签名立即失效
    configureWorkspaceMediaSecret(secretB)
    expect(mediaWorkspace(path, query)).toBeUndefined()
  })
})
