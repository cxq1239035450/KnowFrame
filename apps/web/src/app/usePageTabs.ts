/**
 * @file 页签栏 hook
 * @description 把页签状态与路由连起来：旧地址先替换为新地址（不为旧地址建页签），地址变化时打开或切换到对应页面的页签并记下地址（未知路径不建页签），页签列表按当前企业保存在 sessionStorage，刷新浏览器后恢复；提供切换、关闭、关闭其他、关闭全部与刷新操作，关闭当前页签时跳到相邻页签，刷新时页面重新挂载并让所有数据过期重取。
 */
import { workspaceStorageKey } from '@/lib/workspace'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { findPage, HOME_PATH, legacyRedirect } from './navigation'
import {
  closeAllPageTabs,
  closeOtherPageTabs,
  closePageTab,
  openPageTab,
  type PageTab,
  parseStoredPageTabs,
  refreshPageTab,
  serializePageTabs,
  tabAfterClose,
} from './page-tabs'

const STORAGE_KEY = 'knowframe.page-tabs'

function readStoredTabs(): PageTab[] {
  let tabs: PageTab[]
  try {
    tabs = parseStoredPageTabs(sessionStorage.getItem(workspaceStorageKey(STORAGE_KEY)))
  } catch {
    tabs = parseStoredPageTabs(null)
  }
  return tabs.map(tab => (legacyRedirect(tab.url) ? { ...tab, url: tab.path } : tab))
}

export interface PageTabsController {
  tabs: PageTab[]
  /** 当前地址对应的页面路径；未知路径为 undefined */
  activePath: string | undefined
  /** 页面页签保存的地址，没有页签时为 undefined */
  urlOf: (path: string) => string | undefined
  select: (path: string) => void
  close: (path: string) => void
  closeOthers: (path: string) => void
  closeAll: () => void
  refresh: (path: string) => void
}

export function usePageTabs(): PageTabsController {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const url = `${location.pathname}${location.search}`
  const redirect = legacyRedirect(url)
  const activePath = findPage((redirect ?? url).split('?')[0] ?? '')?.path
  const [tabs, setTabs] = useState<PageTab[]>(() => {
    const stored = readStoredTabs()
    return activePath && !redirect ? openPageTab(stored, activePath, url, Date.now()) : stored
  })
  const [syncedUrl, setSyncedUrl] = useState(url)

  // 在渲染时同步而不是放进 effect：否则切换页面的第一帧里新页面还没有页签，会闪一下 404
  if (syncedUrl !== url) {
    setSyncedUrl(url)
    if (activePath && !redirect)
      setTabs(previous => openPageTab(previous, activePath, url, Date.now()))
  }

  useEffect(() => {
    if (redirect) void navigate(redirect, { replace: true })
  }, [navigate, redirect])

  useEffect(() => {
    try {
      sessionStorage.setItem(workspaceStorageKey(STORAGE_KEY), serializePageTabs(tabs))
    } catch {
      // 隐私模式等无法写入存储时只是刷新后不能恢复页签
    }
  }, [tabs])

  const urlOf = useCallback((path: string) => tabs.find(tab => tab.path === path)?.url, [tabs])

  const select = useCallback(
    (path: string) => {
      const target = tabs.find(tab => tab.path === path)
      if (target && path !== activePath) navigate(target.url)
    },
    [activePath, navigate, tabs],
  )

  const close = useCallback(
    (path: string) => {
      if (path === HOME_PATH) return
      const next = tabAfterClose(tabs, path)
      setTabs(previous => closePageTab(previous, path))
      if (path === activePath && next) navigate(next.url)
    },
    [activePath, navigate, tabs],
  )

  const closeOthers = useCallback(
    (path: string) => {
      const keep = tabs.find(tab => tab.path === path)
      setTabs(previous => closeOtherPageTabs(previous, path))
      if (keep && path !== activePath) navigate(keep.url)
    },
    [activePath, navigate, tabs],
  )

  const closeAll = useCallback(() => {
    const home = tabs.find(tab => tab.path === HOME_PATH)
    setTabs(previous => closeAllPageTabs(previous))
    if (activePath !== HOME_PATH) navigate(home?.url ?? HOME_PATH)
  }, [activePath, navigate, tabs])

  const refresh = useCallback(
    (path: string) => {
      setTabs(previous => refreshPageTab(previous, path))
      void queryClient.invalidateQueries()
    },
    [queryClient],
  )

  return { tabs, activePath, urlOf, select, close, closeOthers, closeAll, refresh }
}
