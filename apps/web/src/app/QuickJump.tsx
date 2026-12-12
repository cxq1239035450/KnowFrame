/**
 * @file 功能快速访问
 * @description 从导航配置检索功能，支持键盘移动和按页签地址跳转，避免维护另一份路由表。
 */
import { SearchOutlined, EnterOutlined } from '@ant-design/icons'
import { Button, Empty, Input, Modal } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { findShortcuts, navTarget } from './navigation'
import type { PageTabsController } from './usePageTabs'

export function QuickJump({ urlOf }: Pick<PageTabsController, 'urlOf'>): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const active = useRef<HTMLButtonElement>(null)
  const choices = findShortcuts(query)
  const show = (): void => {
    setQuery('')
    setIndex(0)
    setOpen(true)
  }
  const choose = (key: string): void => {
    setOpen(false)
    void navigate(navTarget(key, urlOf(key.split('?')[0] ?? key)))
  }
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !event.altKey &&
        !event.isComposing
      ) {
        event.preventDefault()
        show()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [index, query])
  return (
    <>
      <Button
        className="quick-jump-button"
        type="text"
        aria-label="快速访问"
        icon={<SearchOutlined />}
        onClick={show}
      >
        <span className="jump-text">快速访问</span>
        <kbd>Ctrl K</kbd>
      </Button>
      <Modal
        title="快速访问"
        width={500}
        open={open}
        footer={null}
        destroyOnHidden
        onCancel={() => setOpen(false)}
        afterOpenChange={visible => {
          if (visible) active.current?.scrollIntoView({ block: 'nearest' })
        }}
      >
        <Input
          autoFocus
          allowClear
          size="large"
          placeholder="搜索功能或分组"
          aria-label="搜索功能或分组"
          value={query}
          prefix={<SearchOutlined />}
          onChange={e => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={e => {
            if (!choices.length || e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              const option = choices[index]
              if (option) choose(option.key)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length)
            }
          }}
        />
        <div className="jump-list">
          {choices.length ? (
            choices.map(({ label, key, group }, i) => (
              <button
                key={key}
                type="button"
                ref={i === index ? active : null}
                aria-current={i === index}
                onClick={() => choose(key)}
              >
                <span>{label}</span>
                <small>{group}</small>
                {i === index && <EnterOutlined />}
              </button>
            ))
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的功能" />
          )}
        </div>
      </Modal>
    </>
  )
}
