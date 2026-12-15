/**
 * @file 页面缓存
 * @description 按路由懒加载页面组件，并为每个已访问的页签保持挂载（React Activity）：切走时隐藏并暂停页面内的副作用（轮询、定时器等），保留表单、展开状态与滚动位置，切回时恢复；未激活过的恢复页签延后到首次切入时再加载对应页面分包。每个缓存页面用自己页签保存的地址作为路由 location，隐藏的页面不会读到别的页面的查询参数；页签刷新时按版本号重新挂载。未知路径显示 404。
 */
import { Flex, Spin } from 'antd'
import { Activity, memo, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundLazyPage, PAGE_COMPONENTS } from './page-registry'
import type { PageTab } from './page-tabs'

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
  // 首次访问该页签时才触发页面分包加载与挂载，之后一直保持挂载以维持页面缓存
  const [activated, setActivated] = useState(active)
  if (active && !activated) setActivated(true)

  const Page = PAGE_COMPONENTS[tab.path]

  // display: none 会丢掉滚动位置，切回时恢复
  useLayoutEffect(() => {
    if (active && containerRef.current) containerRef.current.scrollTop = scrollTop.current
  }, [active])

  if (!Page || !activated) return null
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
}

export function PageCache({ tabs, activePath }: PageCacheProps): React.JSX.Element {
  return (
    <>
      {tabs.map(tab => (
        <CachedPage key={`${tab.path}#${tab.version}`} tab={tab} active={tab.path === activePath} />
      ))}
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
