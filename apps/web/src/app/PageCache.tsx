/**
 * @file 页面缓存
 * @description 每个页签对应的页面一直挂载（React Activity）：切走时隐藏并暂停页面内的副作用（轮询、定时器等），保留表单、展开状态与滚动位置，切回时恢复。每个缓存页面用自己页签保存的地址作为路由 location，隐藏的页面不会读到别的页面的查询参数；页签刷新时按版本号重新挂载。未知路径显示 404。
 */
import { Activity, type ComponentType, memo, useLayoutEffect, useRef } from 'react'
import { Route, Routes } from 'react-router'
import { AssetLibraryPage } from '@/pages/AssetLibraryPage'
import { EnterprisePage } from '@/pages/EnterprisePage'
import { HomePage } from '@/pages/HomePage'
import { IntelPage } from '@/pages/IntelPage'
import { KnowledgeApprovalsPage } from '@/pages/KnowledgeApprovalsPage'
import { KnowledgePage } from '@/pages/KnowledgePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { VideoAnalysisPage } from '@/pages/VideoAnalysisPage'
import { VideoProductionPage } from '@/pages/VideoProductionPage'
import { VideoEditingPage } from '@/pages/VideoEditingPage'
import { VideoPublishingPage } from '@/pages/VideoPublishingPage'
import { VideoStudioPage } from '@/pages/VideoStudioPage'
import {
  APPROVALS_PATH,
  ASSET_LIBRARY_PATH,
  ENTERPRISE_PATH,
  HOME_PATH,
  INTEL_PATH,
  KNOWLEDGE_PATH,
  VIDEO_ANALYSIS_PATH,
  VIDEO_PRODUCTION_PATH,
  VIDEO_EDITING_PATH,
  VIDEO_PUBLISHING_PATH,
  VIDEO_STUDIO_PATH,
} from './navigation'
import type { PageTab } from './page-tabs'

const PAGE_COMPONENTS: Readonly<Record<string, ComponentType>> = {
  [HOME_PATH]: HomePage,
  [INTEL_PATH]: IntelPage,
  [ENTERPRISE_PATH]: EnterprisePage,
  [VIDEO_ANALYSIS_PATH]: VideoAnalysisPage,
  [VIDEO_STUDIO_PATH]: VideoStudioPage,
  [VIDEO_PRODUCTION_PATH]: VideoProductionPage,
  [VIDEO_EDITING_PATH]: VideoEditingPage,
  [VIDEO_PUBLISHING_PATH]: VideoPublishingPage,
  [ASSET_LIBRARY_PATH]: AssetLibraryPage,
  [KNOWLEDGE_PATH]: KnowledgePage,
  [APPROVALS_PATH]: KnowledgeApprovalsPage,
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
        <Routes location={tab.url}>
          <Route path="*" element={<Page />} />
        </Routes>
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
          <NotFoundPage />
        </div>
      )}
    </>
  )
}
