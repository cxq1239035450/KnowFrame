/**
 * @file 分镜正文的资源标记
 * @description 只在 CodeMirror 视图中添加可点击的图片图标和颜色，不把标签、文件路径或标记字符写进正文。
 */
import { Facet, type Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { findVideoResourceMentions, type VideoShotResource } from '@knowframe/shared'
import { RESOURCE_LABELS } from './shot-resources'

export const shotHighlight = Facet.define<{
  resources: VideoShotResource[]
  missing: Set<string>
  enabled: boolean
}>()

class FileMark extends WidgetType {
  constructor(
    readonly name: string,
    readonly color: string,
  ) {
    super()
  }
  override eq(other: FileMark): boolean {
    return this.name === other.name && this.color === other.color
  }
  toDOM(): HTMLElement {
    const icon = document.createElement('span')
    icon.className = 'shot-file-icon ' + this.color
    icon.dataset.resource = this.name
    icon.setAttribute('aria-hidden', 'true')
    return icon
  }
  override ignoreEvent(): boolean {
    return false
  }
}

export const shotDecorations = EditorView.decorations.compute(['doc', shotHighlight], state => {
  const options = state.facet(shotHighlight)[0]
  if (!options?.enabled) return Decoration.none
  const text = state.doc.toString()
  const ranges: Range<Decoration>[] = []
  for (const hit of text.matchAll(/◆[^◆\n]{1,24}◆|^镜头\s*[0-9一二三四五六七八九十]+/gm)) {
    ranges.push(
      Decoration.mark({ class: 'shot-section-name' }).range(hit.index, hit.index + hit[0].length),
    )
  }
  for (const { resource, from, to } of findVideoResourceMentions(text, options.resources)) {
    const missing = options.missing.has(resource.imageId)
    const color = missing ? 'is-missing' : 'is-' + resource.kind
    const file = missing ? '文件已失效' : (resource.fileName ?? '查看关联图片')
    ranges.push(
      Decoration.widget({ widget: new FileMark(resource.name, color), side: 1 }).range(from),
    )
    ranges.push(
      Decoration.mark({
        class: 'shot-file-word ' + color,
        attributes: {
          'data-resource': resource.name,
          title: RESOURCE_LABELS[resource.kind] + ' · ' + file,
        },
      }).range(from, to),
    )
  }
  return Decoration.set(ranges, true)
})
