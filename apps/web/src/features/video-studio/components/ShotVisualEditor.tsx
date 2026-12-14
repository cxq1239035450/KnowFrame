/**
 * @file 大屏分镜正文输入区
 * @description 用 CodeMirror 处理中文输入、文档选区、撤销和查找替换。资源标记变化不重建编辑器，正文仍以普通文本同步给分镜草稿。
 */
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import {
  closeSearchPanel,
  openSearchPanel,
  search,
  searchKeymap,
  searchPanelOpen,
} from '@codemirror/search'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { VIDEO_MAX_SHOT_VISUAL, type VideoShotResource } from '@knowframe/shared'
import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { shotDecorations, shotHighlight } from '../shot-editor-decorations'

export interface ShotEditorHandle {
  search: () => void
  dismissSearch: () => boolean
  focus: () => void
  insert: (text: string) => void
  appendTemplate: () => void
  selection: () => { from: number; to: number }
}
interface Props {
  ref: Ref<ShotEditorHandle>
  value: string
  disabled: boolean
  highlight: boolean
  resources: VideoShotResource[]
  missing: Set<string>
  fontSize: number
  onChange: (text: string) => void
  onSelection: (text: string) => void
  onOpen: (name: string) => void
  onLimit: () => void
}

const shotTemplate = [
  '◆人物◆',
  '◆道具◆',
  '◆系统面板◆',
  '◆情绪基调◆',
  '◆光影氛围◆',
  '◆场景◆',
  '◆天气◆',
  '◆上一小节结束状态◆',
  '◆固定空间坐标◆',
  '◆人物站位◆',
  '◆本小节人物移动路线◆',
  '◆本小节运镜组合◆',
  '',
  '镜头1',
  '◆景别与光圈景深◆',
  '◆机位与视角构图◆',
  '◆运镜设计◆',
  '◆视听顺接◆',
].join('\n')

const phrases = {
  Find: '查找',
  Replace: '替换为',
  next: '下一个',
  previous: '上一个',
  all: '全选',
  'match case': '区分大小写',
  regexp: '正则表达式',
  'by word': '全词',
  replace: '替换',
  'replace all': '全部替换',
  close: '关闭查找',
}

export function ShotVisualEditor({ ref, ...props }: Props): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(props)
  const marks = useRef(new Compartment())
  const lock = useRef(new Compartment())
  useLayoutEffect(() => {
    latest.current = props
  })
  useImperativeHandle(
    ref,
    () => ({
      search: () => {
        if (view.current) openSearchPanel(view.current)
      },
      dismissSearch: () => {
        const editor = view.current
        return !!editor && searchPanelOpen(editor.state) && closeSearchPanel(editor)
      },
      selection: () => view.current?.state.selection.main ?? { from: 0, to: 0 },
      focus: () => view.current?.focus(),
      appendTemplate: () => {
        const editor = view.current
        if (!editor || latest.current.disabled) return
        const end = editor.state.doc.length
        const prefix = end ? '\n\n' : ''
        editor.dispatch({
          changes: { from: end, insert: prefix + shotTemplate },
          selection: { anchor: end + prefix.length + '◆人物◆'.length },
          scrollIntoView: true,
        })
        editor.focus()
      },
      insert: text => {
        const editor = view.current
        if (!editor || latest.current.disabled) return
        editor.dispatch({ ...editor.state.replaceSelection(text), scrollIntoView: true })
        editor.focus()
      },
    }),
    [],
  )
  useLayoutEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      doc: latest.current.value,
      extensions: [
        EditorView.lineWrapping,
        history(),
        search({ top: true }),
        EditorState.phrases.of(phrases),
        keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': '分镜画面与运镜', spellcheck: 'false' }),
        placeholder('输入分镜描述，选中文字关联人物、道具或场景图片。'),
        marks.current.of([]),
        lock.current.of([]),
        shotDecorations,
        EditorState.transactionFilter.of(tr => {
          if (!tr.docChanged || tr.newDoc.length <= VIDEO_MAX_SHOT_VISUAL) return tr
          queueMicrotask(() => latest.current.onLimit())
          return []
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            const value = update.state.doc.toString()
            if (value !== latest.current.value) latest.current.onChange(value)
          }
          if (update.selectionSet || update.docChanged) {
            const { from, to } = update.state.selection.main
            latest.current.onSelection(update.state.sliceDoc(from, to).trim())
          }
        }),
        EditorView.domEventHandlers({
          click: event => {
            const el = event.target
            const name =
              el instanceof Element
                ? el.closest<HTMLElement>('[data-resource]')?.dataset.resource
                : undefined
            if (!name || !view.current?.state.selection.main.empty) return false
            latest.current.onOpen(name)
            return true
          },
        }),
      ],
    })
    view.current = editor
    editor.focus()
    return () => {
      view.current = null
      editor.destroy()
    }
  }, [])
  useLayoutEffect(() => {
    view.current?.dispatch({
      effects: marks.current.reconfigure(
        shotHighlight.of({
          enabled: props.highlight,
          resources: props.resources,
          missing: props.missing,
        }),
      ),
    })
  }, [props.highlight, props.resources, props.missing])
  useLayoutEffect(() => {
    view.current?.dispatch({
      effects: lock.current.reconfigure(EditorState.readOnly.of(props.disabled)),
    })
  }, [props.disabled])
  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    const old = editor.state.doc.toString()
    if (old === props.value) return
    let from = 0,
      tail = 0
    while (from < old.length && old[from] === props.value[from]) from++
    while (
      tail < Math.min(old.length, props.value.length) - from &&
      old.at(-tail - 1) === props.value.at(-tail - 1)
    )
      tail++
    editor.dispatch({
      changes: {
        from,
        to: old.length - tail,
        insert: props.value.slice(from, props.value.length - tail),
      },
      annotations: Transaction.addToHistory.of(false),
      scrollIntoView: true,
    })
  }, [props.value])
  useLayoutEffect(() => {
    view.current?.requestMeasure()
  }, [props.fontSize])
  return <div ref={host} className="shot-editor-document" style={{ fontSize: props.fontSize }} />
}
