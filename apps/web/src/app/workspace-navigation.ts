/**
 * @file 企业工作空间导航
 * @description 切换企业时仅保留当前功能入口，不把原企业的任务编号、画像、候选或搜索参数传给新空间。
 */
import { HOME_PATH, navKeyFor, VIDEO_PUBLISHING_PATH } from './navigation'

export function workspaceDestination(location: Pick<Location, 'pathname' | 'search'>): string {
  const key = navKeyFor(location.pathname, location.search)
  if (key === VIDEO_PUBLISHING_PATH) {
    const tab = new URLSearchParams(location.search).get('tab')
    if (tab === 'publish' || tab === 'videos') return key + '?tab=' + tab
  }
  return key ?? HOME_PATH
}
