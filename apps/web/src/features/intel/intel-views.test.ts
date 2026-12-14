/**
 * @file 情报中心视图说明测试
 * @description 确认每个子视图都有页头标题与说明，标题与侧边导航的名称一致。
 */
import { describe, expect, it } from 'vitest'
import { INTEL_TABS } from './hooks/useIntelParams'
import { INTEL_VIEW_META } from './intel-views'

describe('INTEL_VIEW_META', () => {
  it('每个子视图都有标题与说明', () => {
    INTEL_TABS.forEach(tab => {
      expect(INTEL_VIEW_META[tab].title).toBeTruthy()
      expect(INTEL_VIEW_META[tab].description).toBeTruthy()
    })
  })

  it('页头说明保持一句话，较长的说明放在问号提示中', () => {
    INTEL_TABS.forEach(tab => {
      expect(INTEL_VIEW_META[tab].description.length).toBeLessThanOrEqual(30)
      expect(INTEL_VIEW_META[tab].help).toBeTruthy()
    })
  })

  it('标题与导航名称一致', () => {
    expect(INTEL_TABS.map(tab => INTEL_VIEW_META[tab].title)).toEqual([
      '热点资讯',
      '爆款内容',
      '用户画像',
      '采集批次',
      '行业采集配置',
    ])
  })
})
