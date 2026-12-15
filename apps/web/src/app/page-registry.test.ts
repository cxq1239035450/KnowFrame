/**
 * @file 路由页面懒加载映射测试
 * @description 验证导航表中的全部已知路径和 404 页面都注册了懒加载器，且每个加载器都能解析出有效的页面组件。
 */
import { describe, expect, it } from 'vitest'
import { PAGES } from './navigation'
import { loadNotFoundPage, NotFoundLazyPage, PAGE_COMPONENTS, PAGE_LOADERS } from './page-registry'

describe('page-registry', () => {
  it('每个导航页面都对应一个懒加载器和组件，没有遗漏或多余路径', () => {
    const navPaths = PAGES.map(page => page.path).sort()
    expect(Object.keys(PAGE_LOADERS).sort()).toEqual(navPaths)
    expect(Object.keys(PAGE_COMPONENTS).sort()).toEqual(navPaths)
    expect(NotFoundLazyPage).toBeDefined()
  })

  // 首个页面要冷加载 Ant Design 等共享依赖，本机单独运行约 45 秒；多套测试并发时会翻倍，逐页拆开并放宽时限，失败时能直接定位到页面。
  it.each([
    ...PAGES.map(page => [page.path, PAGE_LOADERS[page.path]] as const),
    ['404', loadNotFoundPage] as const,
  ])(
    '路由 %s 的懒加载器能解析到页面组件',
    async (path, loader) => {
      expect(loader, `缺少路由 ${path} 的懒加载器`).toBeTypeOf('function')
      const mod = await loader!()
      expect(typeof mod.default, `路由 ${path} 未解析到页面组件`).toBe('function')
    },
    180_000,
  )
})
