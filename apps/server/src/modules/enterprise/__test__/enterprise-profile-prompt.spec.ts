/**
 * @file 企业画像提示词与知识库正文测试
 * @description 验证画像提示词包含官网与补充说明（mock 适配器据“官网：”一行解析官网）与只读模式下只用联网搜索、网页读取和 crawler-hub 工具（优先 map_site 列出官网页面）、限定联网次数、搜索跳转链接不能作为依据的要求、JSON Schema 满足严格结构化输出（每个对象 required 覆盖全部属性且不允许额外属性），以及入库正文的来源说明、槽位键与标题。
 */
import { CRAWLER_HUB_TOOLS_HINT } from '@integrations/agent/agent-web-tools'
import { READ_ONLY_TOOLS_HINT } from '../enterprise-output'
import {
  buildEnterpriseKnowledgeContent,
  enterpriseKnowledgeTitle,
  enterpriseSlotKey,
} from '../profiles/enterprise-knowledge'
import {
  buildEnterpriseProfilePrompt,
  ENTERPRISE_PROFILE_MAX_WEB_CALLS,
  enterpriseProfileJsonSchema,
} from '../profiles/enterprise-profile-prompt'
import { profileContent } from './enterprise.fixtures'

type SchemaNode = {
  type?: string
  properties?: Record<string, SchemaNode>
  required?: string[]
  additionalProperties?: boolean
  items?: SchemaNode
}

function expectStrict(node: SchemaNode): void {
  if (node.type === 'object') {
    expect(node.additionalProperties).toBe(false)
    expect(node.required).toEqual(Object.keys(node.properties ?? {}))
    Object.values(node.properties ?? {}).forEach(expectStrict)
  }
  if (node.items) expectStrict(node.items)
}

describe('企业画像提示词', () => {
  it('包含官网一行与补充说明，没有说明时写“无”', () => {
    const prompt = buildEnterpriseProfilePrompt({
      website: 'https://dqsvalve.com/',
      note: '主推控制阀',
    })
    expect(prompt).toMatch(/^官网：https:\/\/dqsvalve\.com\/$/m)
    expect(prompt).toContain('补充说明：主推控制阀')
    expect(buildEnterpriseProfilePrompt({ website: 'https://a.com/', note: null })).toContain(
      '补充说明：无',
    )
  })

  it('要求用联网搜索、网页读取与 crawler-hub 工具阅读官网，不运行命令', () => {
    const prompt = buildEnterpriseProfilePrompt({ website: 'https://dqsvalve.com/', note: null })
    expect(prompt).toContain('优先打开官网首页')
    expect(prompt).toContain('先用它列出官网链接')
    expect(prompt).toContain(READ_ONLY_TOOLS_HINT)
    expect(prompt).toContain(CRAWLER_HUB_TOOLS_HINT)
  })

  it('限制联网次数，并说明搜索结果的跳转链接不能作为依据', () => {
    const prompt = buildEnterpriseProfilePrompt({ website: 'https://dqsvalve.com/', note: null })
    expect(prompt).toContain(`合计不超过 ${ENTERPRISE_PROFILE_MAX_WEB_CALLS} 次`)
    expect(prompt).toContain('信息足够归纳画像时立即输出结果')
    expect(prompt).toContain('来源链接是搜索引擎的跳转链接，不能作为依据')
  })

  it('JSON Schema 满足严格结构化输出规则', () => {
    expectStrict(enterpriseProfileJsonSchema() as SchemaNode)
  })
})

describe('企业画像知识库正文', () => {
  it('槽位键按画像 id，标题带版本，正文注明是否人工编辑', () => {
    const content = profileContent()
    expect(enterpriseSlotKey('p1')).toBe('enterprise:p1')
    expect(enterpriseKnowledgeTitle(content, 3)).toBe('DQSV 企业画像 v3')
    const edited = buildEnterpriseKnowledgeContent({
      website: 'https://dqsvalve.com/',
      revision: 3,
      edited: true,
      content,
    })
    expect(edited).toContain('经过人工编辑')
    expect(edited).toContain('- 控制阀（阀门）：高压差工况调节')
    expect(edited).toContain('#industrialvalve #controlvalve')
    expect(edited).toContain('- 产品列表：https://dqsvalve.com/products')
    expect(
      buildEnterpriseKnowledgeContent({
        website: 'https://dqsvalve.com/',
        revision: 1,
        edited: false,
        content,
      }),
    ).not.toContain('人工编辑')
  })
})
