/**
 * @file 应用导航配置测试
 * @description 覆盖页面匹配、按地址计算选中菜单与上级分组、两级菜单分组、页签标题、菜单跳转地址与旧工作室地址改写。
 */
import { describe, expect, it } from 'vitest'
import {
  findPage,
  findShortcuts,
  isImmersivePage,
  KNOWLEDGE_GRAPH_URL,
  legacyRedirect,
  NAV_GROUP_KEYS,
  NAV_TREE,
  navAncestors,
  navKeyFor,
  navTarget,
  navTrail,
  pageTabLabel,
} from './navigation'

describe('navigation', () => {
  it('审核与知识菜单与快速访问都可打开 Agent 调用记录', () => {
    expect(navTrail('/agent-calls').map(item => item.label)).toEqual([
      '审核与知识',
      'Agent 调用记录',
    ])
    expect(findShortcuts('Agent 调用').map(item => item.key)).toEqual(['/agent-calls'])
    expect(pageTabLabel('/agent-calls?status=running')).toBe('Agent 调用记录')
  })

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
    expect(findPage('/video-production')?.title).toBe('视频生成')
    expect(findPage('/video-studio')?.title).toBe('脚本创作')
    expect(findPage('/video-publishing')?.title).toBe('成片与发布')
    expect(findPage('/video-editing')?.title).toBe('视频剪辑')
    expect(findPage('/asset-library')?.title).toBe('素材库')
    expect(findPage('/characters')?.title).toBe('角色库')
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

  it('菜单最多两级，按工作流分组，采集准备按企业画像 → 行业采集配置 → 采集批次排列', () => {
    const depth = (nodes: typeof NAV_TREE): number =>
      Math.max(0, ...nodes.map(node => 1 + (node.children ? depth(node.children) : 0)))
    expect(depth(NAV_TREE)).toBe(2)
    expect(NAV_TREE.map(node => node.label)).toEqual([
      '首页',
      '采集准备',
      '情报洞察',
      '内容创作',
      '审核与知识',
    ])
    const prepare = NAV_TREE.find(node => node.key === 'group:prepare')
    expect(prepare?.children?.map(node => node.label)).toEqual([
      '企业画像',
      '行业采集配置',
      '采集批次',
    ])
    expect(NAV_GROUP_KEYS).toHaveLength(4)
  })

  it('上级分组与菜单路径', () => {
    expect(navAncestors('/intel?tab=topics')).toEqual(['group:prepare'])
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
    expect(pageTabLabel('/video-studio?generation=g1')).toBe('脚本创作')
    expect(pageTabLabel('/video-production?generation=g1')).toBe('视频生成')
    expect(pageTabLabel('/video-publishing?tab=publish')).toBe('成片与发布')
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

  it('内容创作按四步顺序排列，生成工作台紧跟视频生成，素材库与角色库放在最后', () => {
    const create = NAV_TREE.find(node => node.key === 'group:create')
    expect(create?.children?.map(node => node.label)).toEqual([
      '视频分析',
      '脚本创作',
      '视频生成',
      '生成工作台',
      '视频剪辑',
      '成片与发布',
      '素材库',
      '角色库',
    ])
  })

  it('只有生成工作台以全屏方式打开', () => {
    expect(isImmersivePage('/video-canvas')).toBe(true)
    expect(isImmersivePage('/video-production')).toBe(false)
    expect(isImmersivePage(undefined)).toBe(false)
  })

  it('工作室旧的成片与发布地址改写到成片与发布页，保留其他参数', () => {
    expect(legacyRedirect('/video-studio?tab=publish&publishRender=r1&generation=g1')).toBe(
      '/video-publishing?tab=publish&publishRender=r1&generation=g1',
    )
    expect(legacyRedirect('/video-studio?tab=videos')).toBe('/video-publishing?tab=videos')
    expect(legacyRedirect('/video-studio/?tab=rate&render=r1')).toBe('/video-publishing?tab=videos')
    expect(legacyRedirect('/video-studio?tab=summary&summaryRender=r1')).toBe(
      '/video-publishing?tab=videos',
    )
    expect(legacyRedirect('/video-studio?tab=generate&generation=g1')).toBeUndefined()
    expect(legacyRedirect('/video-studio')).toBeUndefined()
    expect(legacyRedirect('/intel?tab=videos')).toBeUndefined()
  })
})
