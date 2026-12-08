/**
 * @file Wiki 能力接口
 * @description 定义读取 Wiki 页面与按路径创建或更新页面（发布归档作品）的接口及注入 token。读取页面原用于 Wiki 同步入库，同步功能已移除，当前没有调用方；按路径创建或更新页面由 Wiki 发布服务使用。
 */

export const WIKI_PORT = Symbol('WIKI_PORT')

export interface WikiPageSummary {
  id: number
  path: string
  locale: string
  title: string
  description: string
  isPublished: boolean
  updatedAt: string
}

export interface WikiPage extends WikiPageSummary {
  /** 页面源文本（markdown 等，取决于页面使用的编辑器） */
  content: string
  /** 页面编辑器类型，例如 markdown、ckeditor */
  editor: string
  tags: string[]
  /** 页面的访问地址 */
  url: string
}

export interface UpsertWikiPageInput {
  /** 页面路径，不含语言前缀，例如 knowframe/archive/<任务 id> */
  path: string
  title: string
  description: string
  /** markdown 正文 */
  content: string
  tags: string[]
}

export interface UpsertWikiPageResult {
  id: number
  path: string
  url: string
  created: boolean
}

export interface WikiPort {
  /** 当前没有业务调用方，保留供后续接入 Wiki 读取 */
  listPages(): Promise<WikiPageSummary[]>
  /** 当前没有业务调用方，保留供后续接入 Wiki 读取 */
  getPage(id: number): Promise<WikiPage>
  /** 路径已存在则更新，否则创建；重复调用结果一致 */
  upsertPage(input: UpsertWikiPageInput): Promise<UpsertWikiPageResult>
}
