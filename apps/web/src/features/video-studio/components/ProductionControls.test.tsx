/**
 * @file 镜头制作操作栏回归测试
 * @description 失败后优先核对镜头计划，不能因残留旧片而跳过重试或素材确认；核对分镜后先进入可跳过的素材拓展再送审，素材图生成中或预检有错误时不能送审；“审核与优化”环节只有一个主按钮，按审核是否有效与建议处理情况在重新审核和生成镜头之间切换；只差生成前审核时另给出“跳过审核，直接生成”的次要入口。
 */
import { type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ProductionControls } from './ProductionControls'

function render(patch: Partial<ComponentProps<typeof ProductionControls>>): string {
  return renderToStaticMarkup(
    <ProductionControls
      stage="results"
      move={vi.fn()}
      locked={false}
      current
      checking={false}
      generating={false}
      recover={false}
      available
      canEdit
      modified={false}
      block={undefined}
      onPreview={vi.fn()}
      onReview={vi.fn()}
      onEdit={vi.fn()}
      {...patch}
    />,
  )
}

describe('镜头制作下一步', () => {
  it('生成服务不可用时只提示联系管理员，不显示服务端配置细节', () => {
    const html = render({ stage: 'review', available: false })
    expect(html).toContain('视频生成服务暂不可用，请联系管理员。')
    expect(html).not.toContain('ComfyUI')
  })
  it('核对分镜后先进入可跳过的素材拓展，再提交审核', () => {
    const story = render({ stage: 'story', current: false })
    expect(story).toContain('下一步：素材拓展')
    expect(story).toContain('跳过素材拓展，直接审核')
    const materials = render({ stage: 'materials', current: false })
    expect(materials).toContain('提交分镜审核')
    expect(materials).toContain('素材拓展可以跳过')
    expect(materials).toContain('返回分镜')
  })
  it('素材图生成中或预检有错误时送审按钮不可用', () => {
    const blocked = render({ stage: 'materials', current: false, reviewBlock: '素材拓展正在进行' })
    expect(blocked).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*提交分镜审核/)
    const story = render({ stage: 'story', current: false, reviewBlock: '素材拓展正在进行' })
    expect(story).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*跳过素材拓展/)
  })
  it('分镜审核、计划预览和实际计费分开，已审核时少一次跳转', () => {
    expect(render({ stage: 'review', current: false, reviewFailed: true })).toContain(
      '重新提交审核',
    )
    for (const [stage, label] of [
      ['story', '查看生成计划'],
      ['review', '生成镜头'],
    ] as const) {
      const html = render({ stage })
      expect(html).toContain(label)
      expect(html).toContain('最后确认才提交')
      expect(html).not.toContain('确认生成')
    }
  })
  it('审核与优化：未通过且有待处理建议时主按钮为重新审核，可仍要生成；处理完或通过后生成镜头', () => {
    const pending = render({ stage: 'review', pendingSuggestions: 2, passed: false })
    expect(pending).toContain('还有 2 条审核建议待处理')
    expect(pending).toContain('仍要生成镜头')
    expect(pending.match(/ant-btn-primary/g)).toHaveLength(1)
    expect(render({ stage: 'review', pendingSuggestions: 2, passed: true })).toContain('生成镜头')
    const handled = render({ stage: 'review', pendingSuggestions: 0, passed: false })
    expect(handled).toContain('生成前审核已完成')
    expect(handled).not.toContain('仍要生成镜头')
    const stale = render({ stage: 'review', current: false, reviewed: true })
    expect(stale).toContain('内容有变化，需要重新审核')
    expect(stale).toContain('重新审核')
  })
  it('只差生成前审核时可跳过审核直接生成，审核仍是推荐路径', () => {
    const story = render({ stage: 'story', current: false })
    expect(story).toContain('跳过审核，直接生成')
    expect(story).toContain('跳过素材拓展，直接审核')
    const review = render({ stage: 'review', current: false, reviewed: true })
    expect(review).toContain('跳过审核，直接生成')
    expect(review.match(/ant-btn-primary/g)).toHaveLength(1)
    expect(render({ stage: 'review', current: false, locked: true })).not.toContain(
      '跳过审核，直接生成',
    )
    expect(
      render({
        stage: 'review',
        current: false,
        block: { stage: 'assets', reason: '需要重新确认' },
      }),
    ).not.toContain('跳过审核，直接生成')
    expect(render({ stage: 'review' })).not.toContain('跳过审核，直接生成')
  })
  it('审核中、生成中和合成中不提供重复提交入口', () => {
    expect(render({ stage: 'review', checking: true })).not.toContain('查看生成计划')
    expect(render({ generating: true })).toContain('正在生成视频片段')
    const html = render({ composing: true })
    expect(html).toContain('正在合成视频')
    expect(html).not.toContain('进入视频剪辑')
  })
  it('生成结束后引导剪辑，重做失败可查看旧结果并优先核对计划', () => {
    expect(render({})).toContain('进入视频剪辑')
    const recovery = render({ recover: true })
    expect(recovery).toContain('检查生成计划')
    expect(recovery).toContain('查看已有剪辑')
    expect(recovery).not.toContain('进入视频剪辑')
  })
  it('审核过期或素材未确认时不直接打开生成计划', () => {
    expect(render({ recover: true, current: false })).toContain('查看审核')
    const blocked = render({
      recover: true,
      current: false,
      block: { stage: 'assets', reason: '需要重新确认' },
    })
    expect(blocked).toContain('检查素材')
    expect(blocked).not.toContain('检查生成计划')
  })
})
