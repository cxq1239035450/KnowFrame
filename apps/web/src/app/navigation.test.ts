/**
 * @file 应用导航配置测试
 * @description 覆盖页面匹配、按地址计算选中菜单与上级分组、两级菜单分组、页签标题与菜单跳转地址。
 */
import { describe, expect, it } from 'vitest'
import {
  findPage,
  findShortcuts,
  KNOWLEDGE_GRAPH_URL,
  NAV_GROUP_KEYS,
  NAV_TREE,
  navAncestors,
  navKeyFor,
  navTarget,
  navTrail,
  pageTabLabel,
} from './navigation'

describe('navigation', () => {
  it('知识库与图谱共用一个页面，切换时保留企业和类型', () => {
    expect(pageTabLabel(KNOWLEDGE_GRAPH_URL)).toBe('知识图谱')
    expect(navKeyFor('/knowledge', '?tab=graph')).toBe(KNOWLEDGE_GRAPH_URL)
    expect(navTarget(KNOWLEDGE_GRAPH_URL, '/knowledge?kind=source')).toBe(
      '/knowledge?kind=source&tab=graph',
    )
    expect(navTarget('/knowledge', '/knowledge?tab=graph&profileId=p1')).toBe(
      '/knowledge?profileId=p1',
    )
    expect(findShortcuts('知识 图谱').map(item => item.key)).toEqual([KNOWLEDGE_GRAPH_URL])
    expect(findShortcuts('VIDEO-EDITING')[0]?.label).toBe('视频剪辑')
    expect(findShortcuts('找不到')).toEqual([])
  })

  it('页面按路径精确匹配，忽略结尾斜杠', () => {
    expect(findPage('/')?.title).toBe('首页')
    expect(findPage('/knowledge/')?.title).toBe('知识库')
    expect(findPage('/knowledge-approvals')?.title).toBe('入库审批')
    expect(findPage('/enterprise')?.title).toBe('企业画像')
    expect(findPage('/video-production')?.title).toBe('生成视频')
    expect(findPage('/video-editing')?.title).toBe('视频剪辑')
    expect(findPage('/knowledge/abc')).toBeUndefined()
    expect(findPage('/nope')).toBeUndefined()
  })

  it('情报中心按 tab 参数选中子视图，缺省或非法时取热点资讯；其他页面按路径选中', () => {
    expect(navKeyFor('/intel', '?tab=videos&video=1')).toBe('/intel?tab=videos')
    expect(navKeyFor('/intel', '')).toBe('/intel?tab=news')
    expect(navKeyFor('/intel', '?tab=items')).toBe('/intel?tab=news')
    expect(navKeyFor('/video-studio', '?tab=rate')).toBe('/video-studio')
    expect(navKeyFor('/enterprise', '?tab=profile&profile=p1')).toBe('/enterprise')
    expect(navKeyFor('/knowledge-approvals', '?candidate=1')).toBe('/knowledge-approvals')
    expect(navKeyFor('/nope', '')).toBeUndefined()
  })

  it('菜单最多两级，按工作流分组', () => {
    const depth = (nodes: typeof NAV_TREE): number =>
      Math.max(0, ...nodes.map(node => 1 + (node.children ? depth(node.children) : 0)))
    expect(depth(NAV_TREE)).toBe(2)
    expect(NAV_TREE.map(node => node.label)).toEqual([
      '首页',
      '情报洞察',
      '内容创作',
      '审核与知识',
      '采集与设置',
    ])
    expect(NAV_GROUP_KEYS).toHaveLength(4)
  })

  it('上级分组与菜单路径', () => {
    expect(navAncestors('/intel?tab=topics')).toEqual(['group:settings'])
    expect(navTrail('/knowledge-approvals').map(node => node.label)).toEqual([
      '审核与知识',
      '入库审批',
    ])
    expect(navAncestors('/')).toEqual([])
    expect(navTrail('/missing')).toEqual([])
  })

  it('页签标题：情报中心显示子视图名称，其他页面显示页面名称', () => {
    expect(pageTabLabel('/intel?tab=videos&video=v1')).toBe('爆款内容')
    expect(pageTabLabel('/intel')).toBe('热点资讯')
    expect(pageTabLabel('/video-studio?tab=rate')).toBe('视频工作室')
    expect(pageTabLabel('/video-production?generation=g1')).toBe('生成视频')
    expect(pageTabLabel('/video-editing?generation=g1')).toBe('视频剪辑')
    expect(pageTabLabel('/')).toBe('首页')
    expect(pageTabLabel('/nope')).toBeUndefined()
  })

  it('切换子视图时保留页面已有的其他参数，普通页面回到页签保存的地址', () => {
    expect(navTarget('/intel?tab=videos', '/intel?tab=news&collection=c1')).toBe(
      '/intel?tab=videos&collection=c1',
    )
    expect(navTarget('/intel?tab=topics', undefined)).toBe('/intel?tab=topics')
    expect(navTarget('/knowledge-approvals', '/knowledge-approvals?candidate=k1')).toBe(
      '/knowledge-approvals?candidate=k1',
    )
    expect(navTarget('/video-studio', '/video-studio?tab=rate&render=r1')).toBe(
      '/video-studio?tab=rate&render=r1',
    )
    expect(navTarget('/knowledge', undefined)).toBe('/knowledge')
  })
})
