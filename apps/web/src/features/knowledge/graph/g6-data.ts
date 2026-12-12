/**
 * @file G6 图数据映射
 * @description 将知识网络映射为可拖动的圆点、分组与有向引用，按主题和密度生成画布样式，统一悬停、选中与键盘高亮。
 */
import type { GraphData } from '@antv/g6'
import { arrangeLabels, nodeRadius, nodeTitle, positionNodes } from './graph-layout'
import type { Network, GraphEdge } from './graph-model'
import { nodeColor, type GraphPreferences } from './graph-preferences'

const edgeId = (edge: GraphEdge): string =>
  JSON.stringify([edge.source, edge.target, edge.relation])

export function toGraphData(
  network: Network,
  width: number,
  height: number,
  prefs: GraphPreferences,
): GraphData {
  const { dark } = prefs
  const positions = positionNodes(network, width, height, prefs)
  const nodes = network.nodes.map(n => ({
    ...n,
    ...positions.get(n.id)!,
    radius: nodeRadius(n, network.nodes.length, prefs.nodeSize),
  }))
  const labels = arrangeLabels(nodes, width, height)
  return {
    nodes: nodes.map(node => {
      const color = nodeColor(node, prefs)
      const label = labels.get(node.id)
      const font = Math.round(
        ((node.group || (width >= 500 && nodes.length <= 24) ? 13 : 12) * prefs.labelSize) / 100,
      )
      const radius = node.radius
      return {
        id: node.id,
        states: [],
        style: {
          x: node.x + width / 2,
          y: node.y + height / 2,
          opacity: 1,
          size: 2 * radius,
          fill: color,
          stroke: dark ? '#202023' : '#fff',
          lineWidth: 1.4,
          cursor: 'pointer',
          halo: prefs.ambient && !!node.group,
          haloStroke: color,
          haloStrokeOpacity: dark ? 0.23 : 0.13,
          haloLineWidth: 9,
          label: prefs.labels,
          labelText: label?.title ?? nodeTitle(node, width, nodes.length),
          labelPlacement: label && label.offset < 0 ? 'top' : 'bottom',
          labelOffsetY: label && label.offset < 0 ? -5 : 5,
          labelFontFamily: '"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
          labelFontSize: font,
          labelFontWeight: node.group ? 600 : 400,
          labelFill: dark
            ? node.group
              ? '#f2f1f6'
              : '#c2c0cb'
            : node.group
              ? '#35343d'
              : '#575761',
          labelStroke: dark ? '#202023' : '#fff',
          labelLineWidth: 3,
          labelBackground: prefs.ambient,
          labelBackgroundFill: dark ? '#202023' : '#fff',
          labelBackgroundFillOpacity: 0.88,
          labelPointerEvents: 'none',
          icon: !!node.group,
          iconText: node.group ? String(node.degree) : '',
          iconFill: dark && node.group === 'owner' ? '#252529' : '#fff',
          iconFontSize: Math.min(12, radius * 1.05),
          iconFontWeight: 600,
        },
      }
    }),
    edges: network.edges.map(edge => {
      const citation = edge.relation === 'citation'
      return {
        id: edgeId(edge),
        states: [],
        source: edge.source,
        target: edge.target,
        style: {
          opacity: 1,
          stroke: citation ? (dark ? '#ae95ef' : '#9471d7') : dark ? '#52525a' : '#d7d7dd',
          lineWidth: ((citation ? 1.5 : 1.1) * prefs.lineWidth) / 100,
          lineDash: edge.relation === 'site' ? [5, 4] : [],
          endArrow: citation && prefs.arrows,
          endArrowSize: 7,
          pointerEvents: 'none',
        },
      }
    }),
  }
}
export function highlightStates(network: Network, id?: string): Record<string, string[]> {
  const states: Record<string, string[]> = {}
  const neighbors = id ? network.neighbors.get(id) : undefined
  for (const node of network.nodes) {
    states[node.id] = !neighbors
      ? []
      : node.id === id
        ? ['pointed']
        : neighbors.has(node.id)
          ? ['nearby']
          : ['muted']
  }
  for (const edge of network.edges) {
    states[edgeId(edge)] = !neighbors
      ? []
      : edge.source === id || edge.target === id
        ? ['lit']
        : ['muted']
  }
  return states
}
