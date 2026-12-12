/**
 * @file 图谱动效设置测试
 * @description 验证旧设置迁移、系统减少动态效果和主开关对持续漂浮的影响，禁用时保留用户原有选择。
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, expect, it, vi } from 'vitest'
import { GraphSettings } from './GraphSettings'
import { useGraphMotion } from './useGraphMotion'
import { DEFAULT_PREFS, readPreferences, savePreferences } from './graph-preferences'

const media = vi.hoisted(() => {
  const query = { matches: false }
  vi.stubGlobal('matchMedia', (name: string) =>
    name === '(prefers-reduced-motion: reduce)' ? query : undefined,
  )
  return query
})
afterAll(() => vi.unstubAllGlobals())

it('保留旧版外观并默认开启动效，手动关闭后下次仍为关闭', () => {
  const legacy = {
    ...DEFAULT_PREFS,
    dark: true,
    gravity: 175,
    motion: undefined,
    ambient: undefined,
    linkStrength: undefined,
    textFade: undefined,
  }
  let value = JSON.stringify(legacy)
  vi.stubGlobal('localStorage', {
    getItem: () => value,
    setItem: (_key: string, data: string) => {
      value = data
    },
  })
  const prefs = readPreferences()
  expect(prefs).toEqual({
    ...legacy,
    motion: true,
    ambient: false,
    linkStrength: 100,
    textFade: 100,
  })
  const customized = { ...prefs, ambient: true, linkStrength: 245, textFade: 0, motion: false }
  savePreferences(customized)
  expect(readPreferences()).toEqual(customized)
})

it('系统减少动态效果时禁用开关，解除后恢复用户原有选择', () => {
  function View({ enabled }: { enabled: boolean }): React.JSX.Element {
    const active = useGraphMotion(enabled)
    return (
      <section data-active={active}>
        <GraphSettings
          entries={[]}
          prefs={{ ...DEFAULT_PREFS, motion: enabled, ambient: true }}
          relations={['site']}
          orphans
          onOrphans={vi.fn()}
          onRelations={vi.fn()}
          onUpdate={vi.fn()}
          onReset={vi.fn()}
        />
      </section>
    )
  }
  const normal = renderToStaticMarkup(<View enabled />)
  expect(normal).toContain('data-active="true"')
  const toggle = /<button[^>]+aria-label="图谱动效"[^>]*>/
  const ambient = /<button[^>]+aria-label="持续漂浮与流光"[^>]*>/
  expect(normal.match(toggle)?.[0]).toContain('aria-checked="true"')
  expect(normal.match(ambient)?.[0]).toContain('aria-checked="true"')
  media.matches = true
  const reduced = renderToStaticMarkup(<View enabled />)
  expect(reduced).toContain('data-active="false"')
  expect(reduced).toContain('减少动态效果')
  expect(reduced.match(toggle)?.[0]).toContain('disabled=')
  expect(reduced.match(toggle)?.[0]).toContain('aria-checked="false"')
  expect(reduced.match(ambient)?.[0]).toContain('disabled=')
  expect(reduced.match(ambient)?.[0]).toContain('aria-checked="false"')
  media.matches = false
  expect(renderToStaticMarkup(<View enabled />).match(ambient)?.[0]).toContain(
    'aria-checked="true"',
  )
  const off = renderToStaticMarkup(<View enabled={false} />)
  expect(off).toContain('data-active="false"')
  expect(off.match(ambient)?.[0]).toContain('disabled=')
  expect(off.match(ambient)?.[0]).toContain('aria-checked="false"')
})
