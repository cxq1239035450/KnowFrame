/**
 * @file 大模型 OpenAI 兼容适配器与 mock 工具调用测试
 * @description 用替身 fetch 验证 OpenAI 兼容适配器的请求格式（工具定义、assistant/tool 消息转换、鉴权头）、工具调用解析、未配置向量模型时沿用哈希向量、向量排序与单位化、各类错误的可重试判定；并验证 mock 适配器按关键词先查询后写入、只选择提供的工具、拿到结果后给出总结的确定性行为。
 */
import { IntegrationError } from '../integration.error'
import { hashingEmbedding, MockLlmAdapter } from '../llm/adapters/mock.adapter'
import { OpenAiCompatibleLlmAdapter } from '../llm/adapters/openai-compatible.adapter'
import type { LlmChatMessage, LlmToolDefinition } from '../llm/llm.port'

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const createAdapter = (
  overrides: Partial<ConstructorParameters<typeof OpenAiCompatibleLlmAdapter>[0]> = {},
) =>
  new OpenAiCompatibleLlmAdapter({
    apiUrl: 'http://llm.local/v1/',
    chatModel: 'gpt-test',
    requestTimeoutMs: 5_000,
    ...overrides,
  })

const TOOL: LlmToolDefinition = {
  name: 'list_social_videos',
  description: '查询爆款内容',
  parameters: { type: 'object', properties: { pageSize: { type: 'integer' } } },
}

async function captureError(promise: Promise<unknown>): Promise<IntegrationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  if (!(error instanceof IntegrationError))
    throw new Error(`期望 IntegrationError，实际为 ${String(error)}`)
  return error
}

describe('OpenAiCompatibleLlmAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => fetchMock.mockRestore())

  it('按 tools 协议请求 chat/completions，转换 assistant 工具调用与 tool 结果消息', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'list_social_videos', arguments: '{"pageSize":3}' },
                },
              ],
            },
          },
        ],
      }),
    )
    const messages: LlmChatMessage[] = [
      { role: 'system', content: '规则' },
      { role: 'user', content: '查爆款' },
      { role: 'assistant', content: null, toolCalls: [{ id: 'c0', name: 'x', arguments: '{}' }] },
      { role: 'tool', toolCallId: 'c0', content: '{"ok":true}' },
    ]
    const turn = await createAdapter({ apiKey: 'sk-test' }).chatWithTools({
      messages,
      tools: [TOOL],
      timeoutMs: 1_000,
    })

    expect(turn).toMatchObject({
      content: null,
      toolCalls: [{ id: 'call_1', name: 'list_social_videos', arguments: '{"pageSize":3}' }],
      engine: 'gpt-test',
    })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://llm.local/v1/chat/completions')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer sk-test' })
    const body = JSON.parse(String(init?.body))
    expect(body).toMatchObject({ model: 'gpt-test', tool_choice: 'auto' })
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: { name: TOOL.name, description: TOOL.description, parameters: TOOL.parameters },
      },
    ])
    expect(body.messages[2]).toEqual({
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'c0', type: 'function', function: { name: 'x', arguments: '{}' } }],
    })
    expect(body.messages[3]).toEqual({ role: 'tool', tool_call_id: 'c0', content: '{"ok":true}' })
  })

  it('没有工具时不发送 tools 字段，缺少 arguments 时按空对象处理', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        choices: [
          {
            message: {
              content: '直接回答',
              tool_calls: [{ id: 'c', function: { name: 'list_intel_topics' } }],
            },
          },
        ],
      }),
    )
    const turn = await createAdapter().chatWithTools({
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      timeoutMs: 1_000,
    })
    expect(turn.content).toBe('直接回答')
    expect(turn.toolCalls[0]?.arguments).toBe('{}')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))
    expect(body).not.toHaveProperty('tools')
    expect(fetchMock.mock.calls[0]![1]?.headers).not.toHaveProperty('Authorization')
  })

  it('未配置向量模型时沿用哈希向量，配置后按 index 排序并单位化', async () => {
    expect(await createAdapter().embed({ texts: ['新品'], dimensions: 8 })).toEqual([
      hashingEmbedding('新品', 8),
    ])
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          { index: 1, embedding: [0, 2] },
          { index: 0, embedding: [3, 4] },
        ],
      }),
    )
    const vectors = await createAdapter({ embeddingModel: 'emb' }).embed({
      texts: ['a', 'b'],
      dimensions: 2,
    })
    expect(vectors).toEqual([
      [0.6, 0.8],
      [0, 1],
    ])
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      model: 'emb',
      input: ['a', 'b'],
      dimensions: 2,
    })
  })

  it('向量维度不符、返回格式不符视为不可重试', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ index: 0, embedding: [1] }] }))
    const dims = await captureError(
      createAdapter({ embeddingModel: 'emb' }).embed({ texts: ['a'], dimensions: 2 }),
    )
    expect(dims.retryable).toBe(false)

    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [] }))
    const shape = await captureError(
      createAdapter().chatWithTools({ messages: [], tools: [], timeoutMs: 1_000 }),
    )
    expect(shape.retryable).toBe(false)
  })

  it('429 / 5xx / 网络错误可重试，401 不可重试', async () => {
    const run = () => createAdapter().chatWithTools({ messages: [], tools: [], timeoutMs: 1_000 })
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'slow down' }, 429))
    expect((await captureError(run())).retryable).toBe(true)
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'boom' }, 502))
    expect((await captureError(run())).retryable).toBe(true)
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'bad key' }, 401))
    const unauthorized = await captureError(run())
    expect(unauthorized.retryable).toBe(false)
    expect(unauthorized.message).toContain('HTTP 401')
    fetchMock.mockRejectedValueOnce(
      Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }),
    )
    const network = await captureError(run())
    expect(network.retryable).toBe(true)
    expect(network.message).toContain('连接被拒绝')
  })
})

describe('MockLlmAdapter.chatWithTools', () => {
  const tools = ['list_social_videos', 'create_video_script', 'list_knowledge_candidates'].map(
    name => ({ name, description: name, parameters: { type: 'object' } }),
  )
  const question =
    '帮我查一下最近播放量最高的 3 条 YouTube Shorts 爆款，参考它们创建一条 20 秒的英文脚本'

  it('先查询、再写入、最后总结，结果确定', async () => {
    const llm = new MockLlmAdapter()
    const messages: LlmChatMessage[] = [{ role: 'user', content: question }]

    const first = await llm.chatWithTools({ messages, tools, timeoutMs: 1 })
    expect(first.toolCalls).toEqual([
      {
        id: 'mock-call-1-0',
        name: 'list_social_videos',
        arguments: JSON.stringify({ sort: 'views', pageSize: 3, placement: 'youtube-shorts' }),
      },
    ])
    expect(await llm.chatWithTools({ messages, tools, timeoutMs: 1 })).toEqual(first)

    messages.push(
      { role: 'assistant', content: null, toolCalls: first.toolCalls },
      { role: 'tool', toolCallId: 'mock-call-1-0', content: '[]' },
    )
    const second = await llm.chatWithTools({ messages, tools, timeoutMs: 1 })
    expect(second.toolCalls).toHaveLength(1)
    expect(second.toolCalls[0]?.name).toBe('create_video_script')
    expect(JSON.parse(second.toolCalls[0]!.arguments)).toMatchObject({ durationSec: 20 })

    messages.push(
      { role: 'assistant', content: null, toolCalls: second.toolCalls },
      { role: 'tool', toolCallId: second.toolCalls[0]!.id, content: '{}' },
    )
    const final = await llm.chatWithTools({ messages, tools, timeoutMs: 1 })
    expect(final.toolCalls).toEqual([])
    expect(final.content).toContain('list_social_videos → create_video_script')
  })

  it('只选择本轮提供的工具；没有命中时直接回答', async () => {
    const llm = new MockLlmAdapter()
    const turn = await llm.chatWithTools({
      messages: [{ role: 'user', content: question }],
      tools: [],
      timeoutMs: 1,
    })
    expect(turn.toolCalls).toEqual([])
    expect(turn.content).toContain('不需要调用工具')
  })
})
