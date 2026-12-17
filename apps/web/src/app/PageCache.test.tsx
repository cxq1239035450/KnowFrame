/**
 * @file 页面缓存测试
 * @description 验证 PageCache 的懒加载过渡态、按需首次挂载、切换页签不卸载（keep-alive）、刷新按版本号重挂，以及未知路径 404 懒加载。
 */
import { act, type ComponentType, lazy, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_PATH, INTEL_PATH } from './navigation'
import { type PageTab, selectKeepAlivePaths } from './page-tabs'

interface FakeStyle {
  display: string
  setProperty: (name: string, value: string) => void
  removeProperty: (name: string) => void
  getPropertyValue: (name: string) => string
  getPropertyPriority: (name: string) => string
  [key: string]: unknown
}

interface FakeNode {
  nodeType: number
  nodeName: string
  tagName?: string
  namespaceURI?: string
  ownerDocument: FakeDocument
  parentNode: FakeNode | null
  childNodes: FakeNode[]
  firstChild: FakeNode | null
  lastChild: FakeNode | null
  nextSibling: FakeNode | null
  previousSibling: FakeNode | null
  textContent: string
  nodeValue?: string
  scrollTop: number
  style?: FakeStyle
  attributes?: Map<string, string>
  appendChild: (child: FakeNode) => FakeNode
  insertBefore: (child: FakeNode, ref: FakeNode | null) => FakeNode
  removeChild: (child: FakeNode) => FakeNode
  setAttribute?: (name: string, value: string) => void
  removeAttribute?: (name: string) => void
  getAttribute?: (name: string) => string | null
  addEventListener?: () => void
  removeEventListener?: () => void
}

interface FakeDocument {
  nodeType: number
  nodeName: string
  defaultView: unknown
  documentElement: FakeNode
  createElement: (tag: string) => FakeNode
  createElementNS: (ns: string, tag: string) => FakeNode
  createTextNode: (text: string) => FakeNode
  createComment: (text: string) => FakeNode
  addEventListener: () => void
  removeEventListener: () => void
}

function linkSiblings(parent: FakeNode): void {
  const list = parent.childNodes
  parent.firstChild = list[0] ?? null
  parent.lastChild = list[list.length - 1] ?? null
  for (let i = 0; i < list.length; i++) {
    const node = list[i]!
    node.previousSibling = list[i - 1] ?? null
    node.nextSibling = list[i + 1] ?? null
  }
}

function createFakeStyle(): FakeStyle {
  const props = new Map<string, string>()
  const style: FakeStyle = {
    get display(): string {
      return props.get('display') ?? ''
    },
    set display(value: string) {
      if (value) props.set('display', value)
      else props.delete('display')
    },
    setProperty(name: string, value: string): void {
      if (value) props.set(name, value)
      else props.delete(name)
    },
    removeProperty(name: string): void {
      props.delete(name)
    },
    getPropertyValue(name: string): string {
      return props.get(name) ?? ''
    },
    getPropertyPriority(): string {
      return ''
    },
  }
  return style
}

function createFakeNode(
  doc: FakeDocument,
  nodeType: number,
  nodeName: string,
  text = '',
): FakeNode {
  const attrs = new Map<string, string>()
  let rawText = text
  const node: FakeNode = {
    nodeType,
    nodeName,
    tagName: nodeType === 1 ? nodeName : undefined,
    namespaceURI: nodeType === 1 ? 'http://www.w3.org/1999/xhtml' : undefined,
    ownerDocument: doc,
    parentNode: null,
    childNodes: [],
    firstChild: null,
    lastChild: null,
    nextSibling: null,
    previousSibling: null,
    scrollTop: 0,
    style: nodeType === 1 ? createFakeStyle() : undefined,
    attributes: nodeType === 1 ? attrs : undefined,
    get textContent(): string {
      if (nodeType === 3) return rawText
      return node.childNodes.map(child => child.textContent).join('')
    },
    set textContent(value: string) {
      const next = String(value)
      rawText = next
      if (nodeType === 1) {
        node.childNodes = []
        if (next) {
          const textNode = doc.createTextNode(next)
          textNode.parentNode = node
          node.childNodes.push(textNode)
        }
        linkSiblings(node)
      }
    },
    get nodeValue(): string {
      return rawText
    },
    set nodeValue(value: string) {
      rawText = String(value)
    },
    appendChild(child: FakeNode): FakeNode {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = node
      node.childNodes.push(child)
      linkSiblings(node)
      return child
    },
    insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = node
      const index = ref ? node.childNodes.indexOf(ref) : -1
      if (index < 0) node.childNodes.push(child)
      else node.childNodes.splice(index, 0, child)
      linkSiblings(node)
      return child
    },
    removeChild(child: FakeNode): FakeNode {
      const index = node.childNodes.indexOf(child)
      if (index >= 0) {
        node.childNodes.splice(index, 1)
        child.parentNode = null
        linkSiblings(node)
      }
      return child
    },
    setAttribute(name: string, value: string): void {
      attrs.set(name, String(value))
    },
    removeAttribute(name: string): void {
      attrs.delete(name)
    },
    getAttribute(name: string): string | null {
      return attrs.get(name) ?? null
    },
    addEventListener(): void {},
    removeEventListener(): void {},
  }
  return node
}

function createFakeDocument(): { doc: FakeDocument; win: Record<string, unknown> } {
  class FakeHTMLIFrameElement {}
  const win: Record<string, unknown> = {
    HTMLIFrameElement: FakeHTMLIFrameElement,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  const doc: FakeDocument = {
    nodeType: 9,
    nodeName: '#document',
    defaultView: win,
    documentElement: null as unknown as FakeNode,
    createElement(tag: string): FakeNode {
      return createFakeNode(doc, 1, tag.toUpperCase())
    },
    createElementNS(_ns: string, tag: string): FakeNode {
      return createFakeNode(doc, 1, tag.toUpperCase())
    },
    createTextNode(text: string): FakeNode {
      return createFakeNode(doc, 3, '#text', text)
    },
    createComment(text: string): FakeNode {
      return createFakeNode(doc, 8, '#comment', text)
    },
    addEventListener(): void {},
    removeEventListener(): void {},
  }
  doc.documentElement = doc.createElement('html')
  win.document = doc
  return { doc, win }
}

function findByAttr(root: FakeNode, name: string, value: string): FakeNode | undefined {
  if (root.getAttribute?.(name) === value) return root
  for (const child of root.childNodes) {
    const found = findByAttr(child, name, value)
    if (found) return found
  }
  return undefined
}

const mocks = vi.hoisted(() => {
  const stats = {
    homeLoadCalls: 0,
    intelLoadCalls: 0,
    notFoundLoadCalls: 0,
    homeEffectMounts: 0,
    homeEffectCleanups: 0,
    intelEffectMounts: 0,
    intelEffectCleanups: 0,
    nextInstanceId: 0,
  }
  let resolveIntel: ((mod: { default: ComponentType }) => void) | null = null
  const registry: Record<string, ComponentType> = {}
  const notFoundRef: { current: ComponentType } = {
    current: () => null,
  }
  return {
    stats,
    registry,
    notFoundRef,
    setResolveIntel(fn: ((mod: { default: ComponentType }) => void) | null): void {
      resolveIntel = fn
    },
    getResolveIntel(): ((mod: { default: ComponentType }) => void) | null {
      return resolveIntel
    },
  }
})

vi.mock('antd', () => ({
  Flex: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="page-loading">{children}</div>
  ),
  Spin: ({ 'aria-label': ariaLabel }: { 'aria-label'?: string }) => (
    <span role="progressbar" aria-label={ariaLabel} />
  ),
}))

vi.mock('./page-registry', () => ({
  PAGE_COMPONENTS: mocks.registry,
  NotFoundLazyPage: () => {
    const Comp = mocks.notFoundRef.current
    return <Comp />
  },
}))

import { PageCache } from './PageCache'

function makeHomeComponent(): ComponentType {
  return function MockHomePage(): React.JSX.Element {
    const [instanceId] = useState(() => ++mocks.stats.nextInstanceId)
    const renderCount = useRef(0)
    renderCount.current += 1
    const location = useLocation()
    useEffect(() => {
      mocks.stats.homeEffectMounts += 1
      return () => {
        mocks.stats.homeEffectCleanups += 1
      }
    }, [])
    return (
      <section data-page="home" data-instance={String(instanceId)}>
        home:{instanceId}:{location.pathname}
        {location.search}
      </section>
    )
  }
}

function makeIntelComponent(): ComponentType {
  return function MockIntelPage(): React.JSX.Element {
    const [instanceId] = useState(() => ++mocks.stats.nextInstanceId)
    const location = useLocation()
    useEffect(() => {
      mocks.stats.intelEffectMounts += 1
      return () => {
        mocks.stats.intelEffectCleanups += 1
      }
    }, [])
    return (
      <section data-page="intel" data-instance={String(instanceId)}>
        intel:{instanceId}:{location.pathname}
        {location.search}
      </section>
    )
  }
}

function makeNotFoundComponent(): ComponentType {
  return function MockNotFoundPage(): React.JSX.Element {
    return <section data-page="not-found">404</section>
  }
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('PageCache', () => {
  let doc: FakeDocument
  let container: FakeNode
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const fakeEnv = createFakeDocument()
    doc = fakeEnv.doc
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', fakeEnv.win)
    container = doc.createElement('div')
    root = createRoot(container as unknown as Element)

    mocks.stats.homeLoadCalls = 0
    mocks.stats.intelLoadCalls = 0
    mocks.stats.notFoundLoadCalls = 0
    mocks.stats.homeEffectMounts = 0
    mocks.stats.homeEffectCleanups = 0
    mocks.stats.intelEffectMounts = 0
    mocks.stats.intelEffectCleanups = 0
    mocks.stats.nextInstanceId = 0
    mocks.setResolveIntel(null)

    const HomeComp = makeHomeComponent()
    const NotFoundComp = makeNotFoundComponent()
    mocks.registry[HOME_PATH] = lazy(() => {
      mocks.stats.homeLoadCalls += 1
      return Promise.resolve({ default: HomeComp })
    })
    mocks.registry[INTEL_PATH] = lazy(
      () =>
        new Promise<{ default: ComponentType }>(resolve => {
          mocks.stats.intelLoadCalls += 1
          mocks.setResolveIntel(resolve)
        }),
    )
    mocks.notFoundRef.current = lazy(() => {
      mocks.stats.notFoundLoadCalls += 1
      return Promise.resolve({ default: NotFoundComp })
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    vi.unstubAllGlobals()
  })

  it('按需懒加载当前页签，切换页签时展示加载态且旧页签保持挂载不丢失状态', async () => {
    const homeTab: PageTab = { path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 1 }
    const intelTab: PageTab = {
      path: INTEL_PATH,
      url: `${INTEL_PATH}?tab=videos`,
      version: 0,
      lastActiveAt: 2,
    }
    const tabs: PageTab[] = [homeTab, intelTab]

    // 1. 初始激活首页：只加载首页，不提前加载未激活的恢复页签 /intel
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[HOME_PATH]}>
          <PageCache tabs={tabs} activePath={HOME_PATH} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(mocks.stats.homeLoadCalls).toBe(1)
    expect(mocks.stats.intelLoadCalls).toBe(0)
    expect(findByAttr(container, 'data-page', 'home')?.textContent).toBe('home:1:/')
    expect(mocks.stats.homeEffectMounts).toBe(1)
    expect(mocks.stats.homeEffectCleanups).toBe(0)

    // 2. 切到 /intel：懒加载未完成时显示 Spin 占位；首页容器隐藏但组件实例保留（不卸载），Activity 暂停副作用
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[intelTab.url]}>
          <PageCache tabs={tabs} activePath={INTEL_PATH} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(mocks.stats.intelLoadCalls).toBe(1)
    expect(findByAttr(container, 'aria-label', '页面加载中')).toBeDefined()
    expect(container.childNodes[0]?.style?.display).toBe('none')
    expect(findByAttr(container, 'data-page', 'home')?.getAttribute?.('data-instance')).toBe('1')
    expect(mocks.stats.homeEffectCleanups).toBe(1)

    // 3. /intel 分包加载完成后渲染目标页面，加载占位消失
    const IntelComp = makeIntelComponent()
    await act(async () => {
      mocks.getResolveIntel()?.({ default: IntelComp })
      await flushMicrotasks()
    })

    expect(findByAttr(container, 'aria-label', '页面加载中')).toBeUndefined()
    expect(findByAttr(container, 'data-page', 'intel')?.textContent).toBe(
      'intel:2:/intel?tab=videos',
    )
    expect(mocks.stats.intelEffectMounts).toBe(1)

    // 4. 切回首页：原首页实例与状态完整保留（仍为 instance 1），且 /intel 同样保持挂载
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[HOME_PATH]}>
          <PageCache tabs={tabs} activePath={HOME_PATH} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(container.childNodes[0]?.style?.display).toBe('')
    expect(container.childNodes[1]?.style?.display).toBe('none')
    expect(findByAttr(container, 'data-page', 'home')?.getAttribute?.('data-instance')).toBe('1')
    expect(findByAttr(container, 'data-page', 'intel')?.getAttribute?.('data-instance')).toBe('2')
    expect(mocks.stats.homeEffectMounts).toBe(2)
    expect(mocks.stats.intelEffectCleanups).toBe(1)

    // 5. 刷新首页（version + 1）：重新挂载出新的组件实例
    const refreshedTabs: PageTab[] = [{ ...homeTab, version: 1 }, intelTab]
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[HOME_PATH]}>
          <PageCache tabs={refreshedTabs} activePath={HOME_PATH} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(findByAttr(container, 'data-page', 'home')?.getAttribute?.('data-instance')).toBe('3')
  })

  it('未知路径按需加载并展示 404 页面', async () => {
    const homeTab: PageTab = { path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 1 }

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/unknown']}>
          <PageCache tabs={[homeTab]} activePath={undefined} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(mocks.stats.homeLoadCalls).toBe(0)
    expect(mocks.stats.notFoundLoadCalls).toBe(1)
    expect(findByAttr(container, 'data-page', 'not-found')?.textContent).toBe('404')
  })

  it('超出 maxAlive 保活上限时按 LRU 自动卸载最久未访问的后台页签 DOM，再次切回时按保存地址重新挂载', async () => {
    const enterprisePath = '/enterprise'
    const IntelComp = makeIntelComponent()
    function MockEnterprisePage(): React.JSX.Element {
      const [instanceId] = useState(() => ++mocks.stats.nextInstanceId)
      return (
        <section data-page="enterprise" data-instance={String(instanceId)}>
          enterprise:{instanceId}
        </section>
      )
    }
    mocks.registry[INTEL_PATH] = IntelComp
    mocks.registry[enterprisePath] = MockEnterprisePage

    const tabsStep1: PageTab[] = [
      { path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 10 },
      { path: INTEL_PATH, url: `${INTEL_PATH}?tab=news`, version: 0, lastActiveAt: 20 },
      { path: enterprisePath, url: enterprisePath, version: 0, lastActiveAt: 5 },
    ]

    // 1. 先访问首页，再切到情报页（maxAlive=2，两个已激活页签均保活）
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[HOME_PATH]}>
          <PageCache tabs={tabsStep1} activePath={HOME_PATH} maxAlive={2} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`${INTEL_PATH}?tab=news`]}>
          <PageCache tabs={tabsStep1} activePath={INTEL_PATH} maxAlive={2} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(findByAttr(container, 'data-page', 'home')?.getAttribute?.('data-instance')).toBe('1')
    expect(findByAttr(container, 'data-page', 'intel')?.getAttribute?.('data-instance')).toBe('2')

    // 2. 切到第 3 个页签 /enterprise（maxAlive=2）：保留当前激活页 /enterprise 与最近访问的 /intel(t=20)，自动卸载最久未访问的首页(t=10) DOM
    const tabsStep2: PageTab[] = [
      { path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 10 },
      { path: INTEL_PATH, url: `${INTEL_PATH}?tab=news`, version: 0, lastActiveAt: 20 },
      { path: enterprisePath, url: enterprisePath, version: 0, lastActiveAt: 30 },
    ]
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[enterprisePath]}>
          <PageCache tabs={tabsStep2} activePath={enterprisePath} maxAlive={2} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(findByAttr(container, 'data-page', 'home')).toBeUndefined()
    expect(findByAttr(container, 'data-page', 'intel')?.getAttribute?.('data-instance')).toBe('2')
    expect(findByAttr(container, 'data-page', 'enterprise')?.getAttribute?.('data-instance')).toBe(
      '3',
    )

    // 3. 再次切回首页：首页按原 URL 重新挂载新实例（instance 4），同时最久未访问的 /intel(t=20) 被 LRU 卸载，/enterprise(t=30) 保持挂载
    const tabsStep3: PageTab[] = [
      { path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 40 },
      { path: INTEL_PATH, url: `${INTEL_PATH}?tab=news`, version: 0, lastActiveAt: 20 },
      { path: enterprisePath, url: enterprisePath, version: 0, lastActiveAt: 30 },
    ]
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[HOME_PATH]}>
          <PageCache tabs={tabsStep3} activePath={HOME_PATH} maxAlive={2} />
        </MemoryRouter>,
      )
      await flushMicrotasks()
    })

    expect(findByAttr(container, 'data-page', 'home')?.getAttribute?.('data-instance')).toBe('4')
    expect(findByAttr(container, 'data-page', 'intel')).toBeUndefined()
    expect(findByAttr(container, 'data-page', 'enterprise')?.getAttribute?.('data-instance')).toBe(
      '3',
    )

    expect(
      selectKeepAlivePaths(
        tabsStep3,
        HOME_PATH,
        new Set([HOME_PATH, INTEL_PATH, enterprisePath]),
        2,
      ),
    ).toEqual(new Set([HOME_PATH, enterprisePath]))
  })
})
