/**
 * @file 路由页面懒加载映射
 * @description 将导航路径映射到对应页面的按需加载函数与 React.lazy 组件，避免入口包静态引入全部业务页面。
 */
import { type ComponentType, lazy } from 'react'
import {
  AGENT_CALLS_PATH,
  APPROVALS_PATH,
  ASSET_LIBRARY_PATH,
  CHARACTER_LIBRARY_PATH,
  ENTERPRISE_PATH,
  HOME_PATH,
  INTEL_PATH,
  KNOWLEDGE_PATH,
  VIDEO_ANALYSIS_PATH,
  VIDEO_CANVAS_PATH,
  VIDEO_EDITING_PATH,
  VIDEO_PRODUCTION_PATH,
  VIDEO_PUBLISHING_PATH,
  VIDEO_STUDIO_PATH,
} from './navigation'

export type PageLoader = () => Promise<{ default: ComponentType }>

export const PAGE_LOADERS: Readonly<Record<string, PageLoader>> = {
  [HOME_PATH]: () => import('@/pages/HomePage').then(m => ({ default: m.HomePage })),
  [INTEL_PATH]: () => import('@/pages/IntelPage').then(m => ({ default: m.IntelPage })),
  [ENTERPRISE_PATH]: () =>
    import('@/pages/EnterprisePage').then(m => ({ default: m.EnterprisePage })),
  [VIDEO_ANALYSIS_PATH]: () =>
    import('@/pages/VideoAnalysisPage').then(m => ({ default: m.VideoAnalysisPage })),
  [VIDEO_STUDIO_PATH]: () =>
    import('@/pages/VideoStudioPage').then(m => ({ default: m.VideoStudioPage })),
  [VIDEO_PRODUCTION_PATH]: () =>
    import('@/pages/VideoProductionPage').then(m => ({ default: m.VideoProductionPage })),
  [VIDEO_CANVAS_PATH]: () =>
    import('@/pages/VideoCanvasPage').then(m => ({ default: m.VideoCanvasPage })),
  [VIDEO_EDITING_PATH]: () =>
    import('@/pages/VideoEditingPage').then(m => ({ default: m.VideoEditingPage })),
  [VIDEO_PUBLISHING_PATH]: () =>
    import('@/pages/VideoPublishingPage').then(m => ({ default: m.VideoPublishingPage })),
  [ASSET_LIBRARY_PATH]: () =>
    import('@/pages/AssetLibraryPage').then(m => ({ default: m.AssetLibraryPage })),
  [CHARACTER_LIBRARY_PATH]: () =>
    import('@/pages/CharacterLibraryPage').then(m => ({ default: m.CharacterLibraryPage })),
  [KNOWLEDGE_PATH]: () => import('@/pages/KnowledgePage').then(m => ({ default: m.KnowledgePage })),
  [APPROVALS_PATH]: () =>
    import('@/pages/KnowledgeApprovalsPage').then(m => ({ default: m.KnowledgeApprovalsPage })),
  [AGENT_CALLS_PATH]: () =>
    import('@/pages/AgentCallsPage').then(m => ({ default: m.AgentCallsPage })),
}

export const loadNotFoundPage: PageLoader = () =>
  import('@/pages/NotFoundPage').then(m => ({ default: m.NotFoundPage }))

export const PAGE_COMPONENTS: Readonly<Record<string, ComponentType>> = Object.fromEntries(
  Object.entries(PAGE_LOADERS).map(([path, loader]) => [path, lazy(loader)]),
)

export const NotFoundLazyPage: ComponentType = lazy(loadNotFoundPage)
