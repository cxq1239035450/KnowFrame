/**
 * @file 页面缓存
 * @description 按路由懒加载页面组件，并为最近访问的已激活页签保持挂载（React Activity + LRU 保活上限）：切走时隐藏并暂停页面内的副作用（轮询、定时器等），保留表单、展开状态与滚动位置，切回时恢复；超出 PAGE_CACHE_MAX_ALIVE 保活上限的最久未访问后台页签自动卸载 DOM 释放重型图谱/画布内存（顶部页签项与 URL 仍保留，再次切入时重新挂载）；未激活过的恢复页签延后到首次切入时再加载对应页面分包。未知路径显示 404。
 */
import { Flex, Spin } from 'antd'
import { Activity, memo, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundLazyPage, PAGE_COMPONENTS } from './page-registry'
import { PAGE_CACHE_MAX_ALIVE, type PageTab, selectKeepAlivePaths } from './page-tabs'

function PageLoading(): React.JSX.Element {
  return (
    <Flex align="center" justify="center" style={{ minHeight: 240, height: '100%' }}>
      <Spin aria-label="页面加载中" />
    </Flex>
  )
}

interface CachedPageProps {
  tab: PageTab
  active: boolean
}

const CachedPage = memo(function CachedPage({ tab, active }: CachedPageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const scrollTop = useRef(0)
  const Page = PAGE_COMPONENTS[tab.path]

  // display: none 会丢掉滚动位置，切回时恢复
  useLayoutEffect(() => {
    if (active && containerRef.current) containerRef.current.scrollTop = scrollTop.current
  }, [active])

  if (!Page) return null
  return (
    <div
      ref={containerRef}
      className="app-page"
      style={active ? undefined : { display: 'none' }}
      onScroll={event => {
        if (active) scrollTop.current = event.currentTarget.scrollTop
      }}
    >
      <Activity mode={active ? 'visible' : 'hidden'}>
        <Suspense fallback={<PageLoading />}>
          <Routes location={tab.url}>
            <Route path="*" element={<Page />} />
          </Routes>
        </Suspense>
      </Activity>
    </div>
  )
})

interface PageCacheProps {
  tabs: readonly PageTab[]
  activePath: string | undefined
  /** 同时保活的页签 DOM 实例上限，默认 PAGE_CACHE_MAX_ALIVE（6） */
  maxAlive?: number
}

export function PageCache({
  tabs,
  activePath,
  maxAlive = PAGE_CACHE_MAX_ALIVE,
}: PageCacheProps): React.JSX.Element {
  const [activatedPaths, setActivatedPaths] = useState<ReadonlySet<string>>(() =>
    activePath ? new Set([activePath]) : new Set(),
  )

  const currentTabPaths = new Set(tabs.map(tab => tab.path))
  const hasStale = [...activatedPaths].some(path => !currentTabPaths.has(path))
  const needsAdd = Boolean(
    activePath && currentTabPaths.has(activePath) && !activatedPaths.has(activePath),
  )

  let effectiveActivated = activatedPaths
  if (hasStale || needsAdd) {
    const next = new Set([...activatedPaths].filter(path => currentTabPaths.has(path)))
    if (activePath && currentTabPaths.has(activePath)) next.add(activePath)
    const keep = selectKeepAlivePaths(tabs, activePath, next, maxAlive)
    if (keep.size !== activatedPaths.size || [...keep].some(path => !activatedPaths.has(path))) {
      effectiveActivated = keep
      setActivatedPaths(keep)
    }
  } else {
    const keep = selectKeepAlivePaths(tabs, activePath, activatedPaths, maxAlive)
    if (keep.size !== activatedPaths.size) {
      effectiveActivated = keep
      setActivatedPaths(keep)
    }
  }

  return (
    <>
      {tabs.map(tab =>
        effectiveActivated.has(tab.path) ? (
          <CachedPage
            key={`${tab.path}#${tab.version}`}
            tab={tab}
            active={tab.path === activePath}
          />
        ) : null,
      )}
      {!activePath && (
        <div className="app-page">
          <Suspense fallback={<PageLoading />}>
            <NotFoundLazyPage />
          </Suspense>
        </div>
      )}
    </>
  )
}
