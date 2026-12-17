/**
 * @file 脚本创作入口测试
 * @description 使用服务端静态渲染和模拟接口检查默认输入方式（含出镜角色选择与视频生成方式）、企业限制、草稿恢复时的图片提示，以及对话创建带入设置时取代并暂存草稿。
 */
import { EnterpriseProfileStatus } from '@knowframe/shared'
import { App } from 'antd'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceContext } from '@/lib/workspace-context'
import { type GenerationDraft, loadGenerationDraft, saveGenerationDraft } from '../generation-draft'
import { INITIAL_GENERATION_VALUES } from '../generation-form'
import { briefInitialValues } from '../hooks/useGenerationBrief'
import { GenerationForm } from './GenerationForm'

vi.mock('../api/video-studio.api', () => ({
  useCreateVideoGeneration: () => ({ isPending: false }),
  useIndustryTopics: () => ({ data: { items: [] } }),
  useVideoStudioMeta: () => ({}),
}))
vi.mock('../api/characters.api', () => ({
  useSelectableCharacters: () => ({ data: { items: [] }, isLoading: false, isError: false }),
}))

const enterprise = '00000000-0000-4000-8000-000000000001'
function render(
  status: EnterpriseProfileStatus = EnterpriseProfileStatus.COMPLETED,
  prefill?: GenerationDraft,
): string {
  const current = { id: enterprise, name: '示例企业', status }
  return renderToStaticMarkup(
    <MemoryRouter>
      <App>
        <WorkspaceContext.Provider
          value={{ current, directory: { items: [current], canCreate: true } }}
        >
          <GenerationForm onCreated={vi.fn()} prefill={prefill} />
        </WorkspaceContext.Provider>
      </App>
    </MemoryRouter>,
  )
}

afterEach(() => vi.unstubAllGlobals())

it('新建任务默认自由创作，能填入示例或拖入图片、切换到外贸产品并开始生成', () => {
  const html = render()
  for (const action of [
    '填入示例',
    '拖入产品原图',
    '不作为视频首帧',
    '视频生成方式',
    '参考图保持一致',
    '首帧起拍',
    '示例企业',
    '自由创作',
    '外贸产品',
    '不需要产品三视图',
    '出镜角色',
    '生成脚本',
  ]) {
    expect(html).toContain(action)
  }
  expect(html).not.toContain('内容预设')
  expect(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).not.toContain('disabled')
})

it('恢复表单时仅保留业务参数，企业画像交给工作空间字段独立绑定', () => {
  const values = briefInitialValues({
    ...INITIAL_GENERATION_VALUES,
    enterpriseProfileId: enterprise,
  })
  expect(values).not.toHaveProperty('enterpriseProfileId')
  expect(values).toEqual(INITIAL_GENERATION_VALUES)
})

it('企业未就绪时提示前往企业页并禁止生成', () => {
  const html = render(EnterpriseProfileStatus.GENERATING)
  expect(html).toContain('画像生成中')
  expect(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).toContain('disabled')
})

it('从自由创作草稿恢复文案，缺少图片时明确提示并阻止静默提交', () => {
  let draft = ''
  vi.stubGlobal('sessionStorage', {
    getItem: () => draft,
    setItem: (_key: string, value: string) => {
      draft = value
    },
  })
  saveGenerationDraft(enterprise, {
    values: { ...INITIAL_GENERATION_VALUES, mode: 'free', inputText: '已保存的文案' },
    manual: [],
    hadImage: true,
  })
  const html = render()
  expect(html).toContain('示例企业')
  expect(html).toContain('已保存的文案')
  expect(html).toContain('草稿不保存图片')
  expect(html).toContain('不使用图片')
  expect(html).not.toContain('内容预设')
  expect(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).toContain('disabled')
})

it('对话创建带入的设置取代已暂存的草稿，显示创意要点并立即暂存', () => {
  let draft = ''
  vi.stubGlobal('sessionStorage', {
    getItem: () => draft,
    setItem: (_key: string, value: string) => {
      draft = value
    },
  })
  saveGenerationDraft(enterprise, {
    values: { ...INITIAL_GENERATION_VALUES, inputText: '旧草稿' },
    manual: [],
    hadImage: false,
  })
  const html = render(EnterpriseProfileStatus.COMPLETED, {
    values: {
      ...INITIAL_GENERATION_VALUES,
      inputText: '对话中的文案',
      creativeBrief: '创意方向：开箱对比',
      captionsEnabled: false,
    },
    manual: ['market'],
    hadImage: true,
  })
  expect(html).toContain('已带入对话要点')
  expect(html).toContain('对话中的文案')
  expect(html).toContain('创意方向：开箱对比')
  expect(html).toContain('请重新选择产品原图')
  expect(html).not.toContain('旧草稿')
  expect(loadGenerationDraft(enterprise)?.values).toMatchObject({
    inputText: '对话中的文案',
    creativeBrief: '创意方向：开箱对比',
    captionsEnabled: false,
  })
})
