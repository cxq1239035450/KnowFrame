/**
 * @file Wiki.js 适配器
 * @description 通过 Wiki.js 2.x GraphQL API 列出、读取页面，并按路径创建或更新页面；负责 API Key 鉴权、超时控制、错误转换为 IntegrationError 与返回数据的 Zod 校验。
 */
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import type {
  UpsertWikiPageInput,
  UpsertWikiPageResult,
  WikiPage,
  WikiPageSummary,
  WikiPort,
} from '../wiki.port'

export interface WikiJsAdapterOptions {
  apiUrl: string
  apiKey: string
  /** 新建页面与按路径查找页面使用的语言 */
  locale: string
  timeoutMs: number
}

const CAPABILITY = 'wiki'

/** Wiki.js 的 PageNotFound 错误码 */
const PAGE_NOT_FOUND_CODE = 6003

const GraphQLErrorSchema = z.object({
  message: z.string(),
  extensions: z
    .object({
      exception: z
        .object({ code: z.union([z.number(), z.string()]).optional() })
        .loose()
        .optional(),
    })
    .loose()
    .optional(),
})
type GraphQLError = z.infer<typeof GraphQLErrorSchema>

const GraphQLResponseSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(GraphQLErrorSchema).optional(),
})

const PageListItemSchema = z.object({
  id: z.number().int(),
  path: z.string(),
  locale: z.string(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  isPublished: z.boolean(),
  updatedAt: z.string(),
})

const PageSchema = PageListItemSchema.extend({
  content: z.string(),
  editor: z.string(),
  tags: z.array(z.object({ tag: z.string() })).nullish(),
})

const ResponseResultSchema = z.object({
  succeeded: z.boolean(),
  errorCode: z.number().nullish(),
  message: z.string().nullish(),
})

const ListDataSchema = z.object({ pages: z.object({ list: z.array(PageListItemSchema) }) })
const SingleDataSchema = z.object({ pages: z.object({ single: PageSchema }) })
const SingleByPathDataSchema = z.object({
  pages: z.object({ singleByPath: z.object({ id: z.number().int() }) }),
})
const MutationPayloadSchema = z.object({
  responseResult: ResponseResultSchema,
  page: z.object({ id: z.number().int(), path: z.string() }).nullish(),
})
const CreateDataSchema = z.object({ pages: z.object({ create: MutationPayloadSchema }) })
const UpdateDataSchema = z.object({
  pages: z.object({ update: z.object({ responseResult: ResponseResultSchema }) }),
})

const PAGE_FIELDS = 'id path locale title description isPublished updatedAt'

const LIST_QUERY = `query { pages { list(orderBy: UPDATED) { ${PAGE_FIELDS} } } }`
const SINGLE_QUERY = `query ($id: Int!) { pages { single(id: $id) { ${PAGE_FIELDS} content editor tags { tag } } } }`
const SINGLE_BY_PATH_QUERY = `query ($path: String!, $locale: String!) { pages { singleByPath(path: $path, locale: $locale) { id } } }`
const RESPONSE_RESULT = 'responseResult { succeeded errorCode message }'
const CREATE_MUTATION = `mutation ($content: String!, $description: String!, $editor: String!, $isPublished: Boolean!, $isPrivate: Boolean!, $locale: String!, $path: String!, $tags: [String]!, $title: String!) {
  pages { create(content: $content, description: $description, editor: $editor, isPublished: $isPublished, isPrivate: $isPrivate, locale: $locale, path: $path, tags: $tags, title: $title) { ${RESPONSE_RESULT} page { id path } } }
}`
const UPDATE_MUTATION = `mutation ($id: Int!, $content: String!, $description: String!, $tags: [String]!, $title: String!) {
  pages { update(id: $id, content: $content, description: $description, tags: $tags, title: $title, isPublished: true) { ${RESPONSE_RESULT} } }
}`

class GraphQLRequestError extends Error {
  constructor(readonly errors: GraphQLError[]) {
    super(errors.map(error => error.message).join('；'))
  }
}

function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

const isPageNotFound = (errors: GraphQLError[]): boolean =>
  errors.some(error => Number(error.extensions?.exception?.code) === PAGE_NOT_FOUND_CODE)

const isForbidden = (errors: GraphQLError[]): boolean =>
  errors.some(error => error.message === 'Forbidden')

export class WikiJsAdapter implements WikiPort {
  private readonly baseUrl: string

  constructor(private readonly options: WikiJsAdapterOptions) {
    this.baseUrl = options.apiUrl.replace(/\/+$/, '')
  }

  async listPages(): Promise<WikiPageSummary[]> {
    const data = await this.query(LIST_QUERY, {}, ListDataSchema)
    return data.pages.list.map(page => this.toSummary(page))
  }

  async getPage(id: number): Promise<WikiPage> {
    const data = await this.query(SINGLE_QUERY, { id }, SingleDataSchema)
    const page = data.pages.single
    return {
      ...this.toSummary(page),
      content: page.content,
      editor: page.editor,
      tags: (page.tags ?? []).map(tag => tag.tag),
      url: this.pageUrl(page.locale, page.path),
    }
  }

  async upsertPage(input: UpsertWikiPageInput): Promise<UpsertWikiPageResult> {
    const existingId = await this.findIdByPath(input.path)
    const fields = {
      content: input.content,
      description: input.description,
      tags: input.tags,
      title: input.title,
    }
    if (existingId !== null) {
      const data = await this.query(
        UPDATE_MUTATION,
        { id: existingId, ...fields },
        UpdateDataSchema,
      )
      this.assertSucceeded('更新', data.pages.update.responseResult)
      return {
        id: existingId,
        path: input.path,
        url: this.pageUrl(this.options.locale, input.path),
        created: false,
      }
    }

    const data = await this.query(
      CREATE_MUTATION,
      {
        ...fields,
        editor: 'markdown',
        isPublished: true,
        isPrivate: false,
        locale: this.options.locale,
        path: input.path,
      },
      CreateDataSchema,
    )
    const { responseResult, page } = data.pages.create
    this.assertSucceeded('创建', responseResult)
    if (!page) throw new IntegrationError(CAPABILITY, 'Wiki.js 创建页面成功但未返回页面信息', false)
    return {
      id: page.id,
      path: page.path,
      url: this.pageUrl(this.options.locale, page.path),
      created: true,
    }
  }

  private async findIdByPath(path: string): Promise<number | null> {
    try {
      const data = await this.query(
        SINGLE_BY_PATH_QUERY,
        { path, locale: this.options.locale },
        SingleByPathDataSchema,
      )
      return data.pages.singleByPath.id
    } catch (error) {
      if (
        error instanceof IntegrationError &&
        error.cause instanceof GraphQLRequestError &&
        isPageNotFound(error.cause.errors)
      ) {
        return null
      }
      throw error
    }
  }

  private assertSucceeded(action: string, result: z.infer<typeof ResponseResultSchema>): void {
    if (!result.succeeded) {
      throw new IntegrationError(
        CAPABILITY,
        `Wiki.js ${action}页面失败（${result.errorCode ?? '-'}）：${result.message ?? '未知错误'}`,
        false,
      )
    }
  }

  private toSummary(page: z.infer<typeof PageListItemSchema>): WikiPageSummary {
    return {
      id: page.id,
      path: page.path,
      locale: page.locale,
      title: page.title?.trim() || page.path,
      description: page.description ?? '',
      isPublished: page.isPublished,
      updatedAt: page.updatedAt,
    }
  }

  private pageUrl(locale: string, path: string): string {
    return `${this.baseUrl}/${locale}/${path}`
  }

  private async query<T>(
    query: string,
    variables: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/graphql`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      })
    } catch (error) {
      const message =
        errorName(error) === 'TimeoutError'
          ? `Wiki.js 请求超时（${this.options.timeoutMs}ms）`
          : `无法连接 Wiki.js：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    const text = await response.text().catch(() => '')
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw new IntegrationError(
        CAPABILITY,
        `Wiki.js 返回 HTTP ${response.status}：${text.slice(0, 200)}`,
        retryable,
      )
    }

    const parsed = GraphQLResponseSchema.safeParse(body)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Wiki.js 返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    // Wiki.js 的鉴权与业务错误都以 GraphQL errors 返回（鉴权失败时 HTTP 为 500），属于确定性错误，重试无意义
    if (parsed.data.errors?.length) {
      const cause = new GraphQLRequestError(parsed.data.errors)
      const message = isForbidden(parsed.data.errors)
        ? 'Wiki.js 拒绝访问（Forbidden）：请确认 WIKIJS_API_KEY 有效（无效的 Key 会被当作匿名访客），且所属用户组有读写页面权限'
        : `Wiki.js 请求失败：${cause.message}`
      throw new IntegrationError(CAPABILITY, message, false, { cause })
    }
    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw new IntegrationError(CAPABILITY, `Wiki.js 返回 HTTP ${response.status}`, retryable)
    }

    const data = schema.safeParse(parsed.data.data)
    if (!data.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Wiki.js 返回数据不符合预期：${z.prettifyError(data.error)}`,
        false,
      )
    }
    return data.data
  }
}
