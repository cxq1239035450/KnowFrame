/**
 * @file 大屏分镜侧栏状态规则测试
 * @description 验证关联面板与图片素材栏的切换，以及从资源名、选词和素材栏打开关联面板时的初始状态。
 */
import type { VideoShotResource } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { linkResourcePanel, openResourcePanel, visibleAside } from './shot-editor-state'

const catalog: VideoShotResource[] = [
  { kind: 'prop', name: '球阀', imageId: '00000000-0000-4000-8000-000000000001' },
]

describe('大屏分镜侧栏', () => {
  it('点已有资源名编辑该资源，不带选词；其他情况用选词新建', () => {
    expect(openResourcePanel(catalog, '球阀', '阀体')).toEqual({
      selectedName: '球阀',
      selectionText: '',
    })
    expect(openResourcePanel(catalog, undefined, '阀体')).toEqual({
      selectedName: undefined,
      selectionText: '阀体',
    })
    expect(openResourcePanel(catalog, '已删除', '')).toEqual({
      selectedName: undefined,
      selectionText: '',
    })
  })

  it('从素材栏关联时预选图片并保留选词', () => {
    expect(linkResourcePanel(catalog[0]!.imageId, '阀体')).toEqual({
      initialImageId: catalog[0]!.imageId,
      selectionText: '阀体',
    })
  })

  it('关联面板优先，关闭后按开关显示素材栏', () => {
    const panel = linkResourcePanel(catalog[0]!.imageId, '')
    expect(visibleAside(panel, true)).toBe('resource')
    expect(visibleAside(panel, false)).toBe('resource')
    expect(visibleAside(undefined, true)).toBe('materials')
    expect(visibleAside(undefined, false)).toBeNull()
  })
})
