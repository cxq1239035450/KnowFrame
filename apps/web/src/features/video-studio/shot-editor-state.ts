/**
 * @file 大屏分镜侧栏状态规则
 * @description 决定右侧显示关联面板还是图片素材栏，以及从资源名、选词或素材栏打开关联面板时的初始状态。纯函数，便于单测。
 */
import type { VideoShotResource } from '@knowframe/shared'

export interface ShotPanelState {
  selectedName?: string
  initialImageId?: string
  selectionText: string
}

/** 点已有资源名时编辑该资源；否则用当前选词新建 */
export function openResourcePanel(
  catalog: VideoShotResource[],
  name: string | undefined,
  selection: string,
): ShotPanelState {
  const item = catalog.find(resource => resource.name === name)
  return { selectedName: item?.name, selectionText: item ? '' : selection }
}

/** 从素材栏关联：预先选中这张图，选词仍作为资源名称 */
export function linkResourcePanel(imageId: string, selection: string): ShotPanelState {
  return { initialImageId: imageId, selectionText: selection }
}

/** 关联面板打开时暂时让出位置，关闭后素材栏按开关恢复 */
export function visibleAside(
  panel: ShotPanelState | undefined,
  materials: boolean,
): 'resource' | 'materials' | null {
  if (panel) return 'resource'
  return materials ? 'materials' : null
}
