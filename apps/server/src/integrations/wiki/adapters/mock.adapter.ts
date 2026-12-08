/**
 * @file Wiki mock 适配器
 * @description 进程内存实现的 Wiki：预置两篇确定性的示例页面，发布的页面写入内存，用于本地开发与离线测试。
 */
import type {
  UpsertWikiPageInput,
  UpsertWikiPageResult,
  WikiPage,
  WikiPageSummary,
  WikiPort,
} from '../wiki.port'

const MOCK_BASE_URL = 'https://wiki.mock.knowframe.dev'
const LOCALE = 'zh'

const seedPages = (): WikiPage[] => [
  {
    id: 1,
    path: 'product/overview',
    locale: LOCALE,
    title: '产品介绍',
    description: '示例产品的定位与核心卖点',
    isPublished: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
    content: '# 产品介绍\n\n面向年轻办公人群的轻薄笔记本，核心卖点：轻薄、长续航、快充。',
    editor: 'markdown',
    tags: ['product'],
    url: `${MOCK_BASE_URL}/${LOCALE}/product/overview`,
  },
  {
    id: 2,
    path: 'brand/guidelines',
    locale: LOCALE,
    title: '品牌规范',
    description: '视频中的品牌色、口播用语与禁用词',
    isPublished: true,
    updatedAt: '2026-01-02T00:00:00.000Z',
    content: '# 品牌规范\n\n主色为深蓝；口播避免使用“最”“第一”等绝对化用语。',
    editor: 'markdown',
    tags: ['brand'],
    url: `${MOCK_BASE_URL}/${LOCALE}/brand/guidelines`,
  },
]

export class MockWikiAdapter implements WikiPort {
  private readonly pages = new Map<number, WikiPage>(seedPages().map(page => [page.id, page]))

  async listPages(): Promise<WikiPageSummary[]> {
    return [...this.pages.values()].map(
      ({ id, path, locale, title, description, isPublished, updatedAt }) => ({
        id,
        path,
        locale,
        title,
        description,
        isPublished,
        updatedAt,
      }),
    )
  }

  async getPage(id: number): Promise<WikiPage> {
    const page = this.pages.get(id)
    if (!page) throw new Error(`Wiki 页面不存在：${id}`)
    return { ...page }
  }

  async upsertPage(input: UpsertWikiPageInput): Promise<UpsertWikiPageResult> {
    const existing = [...this.pages.values()].find(page => page.path === input.path)
    const id = existing?.id ?? Math.max(0, ...this.pages.keys()) + 1
    const url = `${MOCK_BASE_URL}/${LOCALE}/${input.path}`
    this.pages.set(id, {
      id,
      locale: LOCALE,
      isPublished: true,
      // 固定时间保证同一输入的输出一致
      updatedAt: existing?.updatedAt ?? '2026-01-03T00:00:00.000Z',
      editor: 'markdown',
      url,
      ...input,
    })
    return { id, path: input.path, url, created: !existing }
  }
}
