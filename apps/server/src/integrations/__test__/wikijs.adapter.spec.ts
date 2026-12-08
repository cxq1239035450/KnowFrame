/**
 * @file Wiki.js 适配器测试
 * @description 用替身 fetch 验证 GraphQL 请求（鉴权头、查询变量）、页面映射、按路径创建或更新，以及鉴权失败、网络错误、业务失败的错误转换。
 */
import { WikiJsAdapter } from '../wiki/adapters/wikijs.adapter'
import { IntegrationError } from '../integration.error'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const notFound = {
  data: { pages: { singleByPath: null } },
  errors: [{ message: 'This page does not exist.', extensions: { exception: { code: 6003 } } }],
}
const ok = { succeeded: true, errorCode: 0, message: 'ok' }

const createAdapter = () =>
  new WikiJsAdapter({
    apiUrl: 'http://wiki.local:8080/',
    apiKey: 'wk-test',
    locale: 'zh',
    timeoutMs: 1_000,
  })

async function captureError(promise: Promise<unknown>): Promise<IntegrationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  if (!(error instanceof IntegrationError))
    throw new Error(`期望 IntegrationError，实际为 ${String(error)}`)
  return error
}

const requestBody = (
  call: Parameters<typeof fetch>,
): { query: string; variables: Record<string, unknown> } => JSON.parse(String(call[1]?.body))

describe('WikiJsAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('列出页面：带 Bearer 鉴权调用 /graphql，空标题回退为路径', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        data: {
          pages: {
            list: [
              {
                id: 1,
                path: 'home',
                locale: 'zh',
                title: '首页',
                description: null,
                isPublished: true,
                updatedAt: '2026-12-01T00:00:00Z',
              },
              {
                id: 2,
                path: 'docs/a',
                locale: 'zh',
                title: '',
                description: '说明',
                isPublished: false,
                updatedAt: '2026-12-02T00:00:00Z',
              },
            ],
          },
        },
      }),
    )

    const pages = await createAdapter().listPages()

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://wiki.local:8080/graphql')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer wk-test' })
    expect(pages).toEqual([
      {
        id: 1,
        path: 'home',
        locale: 'zh',
        title: '首页',
        description: '',
        isPublished: true,
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 2,
        path: 'docs/a',
        locale: 'zh',
        title: 'docs/a',
        description: '说明',
        isPublished: false,
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ])
  })

  it('读取页面：返回正文、编辑器、标签与访问地址', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        data: {
          pages: {
            single: {
              id: 7,
              path: 'product/x1',
              locale: 'zh',
              title: 'X1',
              description: '新品',
              isPublished: true,
              updatedAt: '2026-12-01T00:00:00Z',
              content: '# X1',
              editor: 'markdown',
              tags: [{ tag: 'product' }],
            },
          },
        },
      }),
    )

    const page = await createAdapter().getPage(7)

    expect(requestBody(fetchMock.mock.calls[0]!).variables).toEqual({ id: 7 })
    expect(page).toMatchObject({
      id: 7,
      content: '# X1',
      editor: 'markdown',
      tags: ['product'],
      url: 'http://wiki.local:8080/zh/product/x1',
    })
  })

  it('路径不存在时创建页面', async () => {
    fetchMock.mockResolvedValueOnce(json(notFound)).mockResolvedValueOnce(
      json({
        data: {
          pages: { create: { responseResult: ok, page: { id: 9, path: 'kf/archive/t1' } } },
        },
      }),
    )

    const result = await createAdapter().upsertPage({
      path: 'kf/archive/t1',
      title: '作品',
      description: 'd',
      content: '# 作品',
      tags: ['knowframe'],
    })

    expect(result).toEqual({
      id: 9,
      path: 'kf/archive/t1',
      url: 'http://wiki.local:8080/zh/kf/archive/t1',
      created: true,
    })
    expect(requestBody(fetchMock.mock.calls[0]!).variables).toEqual({
      path: 'kf/archive/t1',
      locale: 'zh',
    })
    const create = requestBody(fetchMock.mock.calls[1]!)
    expect(create.query).toContain('create(')
    expect(create.variables).toMatchObject({
      editor: 'markdown',
      isPublished: true,
      isPrivate: false,
      locale: 'zh',
      tags: ['knowframe'],
    })
  })

  it('路径已存在时更新页面', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ data: { pages: { singleByPath: { id: 5 } } } }))
      .mockResolvedValueOnce(json({ data: { pages: { update: { responseResult: ok } } } }))

    const result = await createAdapter().upsertPage({
      path: 'kf/archive/t1',
      title: '作品',
      description: 'd',
      content: '# 新内容',
      tags: [],
    })

    expect(result).toMatchObject({ id: 5, created: false })
    const update = requestBody(fetchMock.mock.calls[1]!)
    expect(update.query).toContain('update(')
    expect(update.variables).toMatchObject({ id: 5, content: '# 新内容' })
  })

  it('创建失败（responseResult.succeeded=false）转为不可重试错误', async () => {
    fetchMock.mockResolvedValueOnce(json(notFound)).mockResolvedValueOnce(
      json({
        data: {
          pages: {
            create: {
              responseResult: {
                succeeded: false,
                errorCode: 6002,
                message: 'Page already exists',
              },
              page: null,
            },
          },
        },
      }),
    )
    const error = await captureError(
      createAdapter().upsertPage({
        path: 'p',
        title: 't',
        description: '',
        content: 'c',
        tags: [],
      }),
    )
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('Page already exists')
  })

  it('API 未开启（HTTP 500 + GraphQL errors）转为不可重试错误并带上原因', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        {
          data: {},
          errors: [
            { message: 'API is disabled. You must enable it from the Administration Area first.' },
          ],
        },
        500,
      ),
    )
    const error = await captureError(createAdapter().listPages())
    expect(error.capability).toBe('wiki')
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('API is disabled')
  })

  it('权限不足（Forbidden）时提示检查 API Key 与用户组权限', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ data: { pages: { create: null } }, errors: [{ message: 'Forbidden' }] }, 200),
    )
    const error = await captureError(createAdapter().listPages())
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('WIKIJS_API_KEY')
  })

  it('非 JSON 的 5xx 与网络错误可重试', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
    expect((await captureError(createAdapter().listPages())).retryable).toBe(true)

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await captureError(createAdapter().listPages())).retryable).toBe(true)

    fetchMock.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    expect((await captureError(createAdapter().listPages())).message).toContain('超时')
  })

  it('返回数据结构不符时不可重试', async () => {
    fetchMock.mockResolvedValueOnce(json({ data: { pages: { list: [{ id: 'x' }] } } }))
    expect((await captureError(createAdapter().listPages())).retryable).toBe(false)
  })
})
