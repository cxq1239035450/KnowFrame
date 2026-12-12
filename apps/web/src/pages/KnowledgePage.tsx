/**
 * @file 知识库页
 * @description 统一知识库和图谱入口，视图与筛选条件跟随页面地址。
 */
import { KnowledgeBrowser } from '@/features/knowledge/components/KnowledgeBrowser'

export function KnowledgePage(): React.JSX.Element {
  return <KnowledgeBrowser />
}
