/**
 * @file 企业工作空间入口测试
 * @description 通过模拟空间目录验证登录、访问受限、首次选择和画像状态。目录授权之前不渲染业务页。
 */
import { EnterpriseProfileStatus, ErrorCode } from '@knowframe/shared'
import { Form } from 'antd'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { ApiError } from '@/lib/request'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { WorkspaceGate } from './WorkspaceGate'

const { getDirectory, getCurrent } = vi.hoisted(() => ({
  getDirectory: vi.fn(),
  getCurrent: vi.fn(),
}))
vi.mock('@/features/enterprise/api/workspace.api', () => ({ useWorkspaceDirectory: getDirectory }))
vi.mock('@/lib/workspace', () => ({ currentWorkspaceId: getCurrent, hasWorkspaceAccessKey: false }))

const company = {
  id: '00000000-0000-4000-8000-000000000001',
  name: '示例企业',
  status: EnterpriseProfileStatus.COMPLETED,
}
const company2 = { ...company, id: '00000000-0000-4000-8000-000000000002', name: '其他工作空间' }

function WorkspaceForm(): React.JSX.Element {
  const ready = useWorkspaceReady()
  return (
    <Form>
      <WorkspaceProfileField />
      <button disabled={!ready}>提交业务任务</button>
    </Form>
  )
}

function render(): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <WorkspaceGate>
        <WorkspaceForm />
      </WorkspaceGate>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  getCurrent.mockReturnValue(undefined)
})

it('尚无企业时仅管理员可创建第一个工作空间', () => {
  getDirectory.mockReturnValue({ data: { items: [], canCreate: true } })
  expect(render()).toContain('新建企业工作空间')
  getDirectory.mockReturnValue({ data: { items: [], canCreate: false } })
  const html = render()
  expect(html).toContain('请联系管理员')
  expect(html).not.toContain('新建企业工作空间')
  expect(html).not.toContain('提交业务任务')
})

it('多企业首次进入或已选工作空间被移除时不挂载业务页', () => {
  getDirectory.mockReturnValue({ data: { items: [company, company2], canCreate: false } })
  expect(render()).toContain('选择企业工作空间')
  getCurrent.mockReturnValue(company.id)
  getDirectory.mockReturnValue({ data: { items: [company2], canCreate: false } })
  expect(render()).not.toContain('提交业务任务')
})

it.each([
  [401, '工作空间访问密钥'],
  [403, '读取工作空间失败'],
] as const)('目录返回 %i 时即使有缓存也不挂载业务页', (status, label) => {
  getCurrent.mockReturnValue(company.id)
  getDirectory.mockReturnValue({
    data: { items: [company], canCreate: true },
    error: new ApiError('请求失败', status, ErrorCode.HTTP_ERROR),
  })
  const html = render()
  expect(html).toContain(label)
  expect(html).not.toContain('提交业务任务')
})

it('入口读取失败时提供重试', () => {
  getDirectory.mockReturnValue({ error: new Error('网络不可用') })
  const html = render()
  expect(html).toContain('网络不可用')
  expect(html).toMatch(/重\s*试/)
  expect(html).not.toContain('提交业务任务')
})

it.each([
  [EnterpriseProfileStatus.GENERATING, '画像生成中，查看进度'],
  [EnterpriseProfileStatus.FAILED, '画像未就绪，去重新生成'],
  [EnterpriseProfileStatus.COMPLETED, ''],
] as const)('画像状态为 %s 时表单固定当前企业并据此限制提交', (status, hint) => {
  getCurrent.mockReturnValue(company.id)
  getDirectory.mockReturnValue({
    data: { items: [company2, { ...company, status }], canCreate: true },
  })
  const html = render()
  expect(html).not.toContain(company2.name)
  if (hint) {
    expect(html).toContain(hint)
    expect(html).toContain('href="/enterprise"')
    expect(html).toContain('<button disabled="">提交业务任务')
  } else {
    expect(html).not.toContain('href="/enterprise"')
    expect(html).toContain('<button>提交业务任务')
  }
})
