/**
 * @file 页签状态测试
 * @description 覆盖打开与切换页签、超过上限时关闭最久没用的、首页不可关闭、关闭后切换目标、刷新与存储读写。
 */
import { describe, expect, it } from 'vitest'
import {
  closeAllPageTabs,
  closeOtherPageTabs,
  closePageTab,
  initialPageTabs,
  openPageTab,
  parseStoredPageTabs,
  refreshPageTab,
  serializePageTabs,
  tabAfterClose,
} from './page-tabs'

const paths = (tabs: { path: string }[]) => tabs.map(tab => tab.path)

describe('page-tabs', () => {
  it('打开新页面追加页签，再次打开只更新地址并保留其他页签对象', () => {
    let tabs = openPageTab(initialPageTabs(), '/intel', '/intel?tab=news', 1)
    tabs = openPageTab(tabs, '/knowledge', '/knowledge', 2)
    const knowledge = tabs[2]
    tabs = openPageTab(tabs, '/intel', '/intel?tab=videos', 3)
    expect(paths(tabs)).toEqual(['/', '/intel', '/knowledge'])
    expect(tabs[1]).toMatchObject({ url: '/intel?tab=videos', lastActiveAt: 3 })
    expect(tabs[2]).toBe(knowledge)
  })

  it('超过上限时关闭最久没用的页签，首页和刚打开的保留', () => {
    let tabs = initialPageTabs()
    tabs = openPageTab(tabs, '/intel', '/intel', 1, 3)
    tabs = openPageTab(tabs, '/knowledge', '/knowledge', 2, 3)
    tabs = openPageTab(tabs, '/intel', '/intel', 3, 3)
    tabs = openPageTab(tabs, '/video-studio', '/video-studio', 4, 3)
    expect(paths(tabs)).toEqual(['/', '/intel', '/video-studio'])
  })

  it('首页不能关闭；关闭其他与关闭全部都保留首页', () => {
    let tabs = openPageTab(initialPageTabs(), '/intel', '/intel', 1)
    tabs = openPageTab(tabs, '/knowledge', '/knowledge', 2)
    expect(paths(closePageTab(tabs, '/'))).toEqual(['/', '/intel', '/knowledge'])
    expect(paths(closePageTab(tabs, '/intel'))).toEqual(['/', '/knowledge'])
    expect(paths(closeOtherPageTabs(tabs, '/knowledge'))).toEqual(['/', '/knowledge'])
    expect(paths(closeAllPageTabs(tabs))).toEqual(['/'])
  })

  it('关闭后优先切到右侧页签，没有时切到左侧', () => {
    let tabs = openPageTab(initialPageTabs(), '/intel', '/intel', 1)
    tabs = openPageTab(tabs, '/knowledge', '/knowledge', 2)
    expect(tabAfterClose(tabs, '/intel')?.path).toBe('/knowledge')
    expect(tabAfterClose(tabs, '/knowledge')?.path).toBe('/intel')
    expect(tabAfterClose(tabs, '/missing')).toBeUndefined()
  })

  it('刷新只给目标页签的版本号加一', () => {
    const tabs = openPageTab(initialPageTabs(), '/intel', '/intel', 1)
    const refreshed = refreshPageTab(tabs, '/intel')
    expect(refreshed[1]?.version).toBe(1)
    expect(refreshed[0]).toBe(tabs[0])
  })

  it('存储读写：丢弃未知页面、地址不一致与重复的页签，损坏时只剩首页', () => {
    const tabs = openPageTab(initialPageTabs(), '/intel', '/intel?tab=videos', 5)
    expect(parseStoredPageTabs(serializePageTabs(tabs))).toEqual([
      { path: '/', url: '/', version: 0, lastActiveAt: 0 },
      { path: '/intel', url: '/intel?tab=videos', version: 0, lastActiveAt: 5 },
    ])
    const dirty = JSON.stringify([
      { path: '/nope', url: '/nope', lastActiveAt: 1 },
      { path: '/intel', url: '/knowledge', lastActiveAt: 1 },
      { path: '/knowledge', url: '/knowledge', lastActiveAt: 1 },
      { path: '/knowledge', url: '/knowledge', lastActiveAt: 2 },
    ])
    expect(paths(parseStoredPageTabs(dirty))).toEqual(['/', '/knowledge'])
    expect(paths(parseStoredPageTabs('{bad'))).toEqual(['/'])
    expect(paths(parseStoredPageTabs(null))).toEqual(['/'])
  })
})
