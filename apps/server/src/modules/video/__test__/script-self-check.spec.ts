/**
 * @file 脚本交付前自查清单测试
 * @description 验证清单按顺序编号输出，且不包含审核要求已声明不扣分的制作约定，避免写稿与审核口径冲突。
 */
import { SCRIPT_SELF_CHECKS, scriptSelfCheckLines } from '../studio/script-self-check'

describe('scriptSelfCheckLines', () => {
  it('每条规则按顺序编号并带标题', () => {
    const lines = scriptSelfCheckLines()
    expect(lines).toHaveLength(SCRIPT_SELF_CHECKS.length)
    expect(lines[0]).toMatch(/^1\. 动作密度：每 3 秒最多安排 2 个动作/)
    expect(lines.at(-1)).toMatch(new RegExp(`^${SCRIPT_SELF_CHECKS.length}\\. 只讲一件事：`))
  })

  it('不把使用 AI 参考图或负面提示词排除画面文字列为问题', () => {
    const text = scriptSelfCheckLines().join('\n')
    expect(text).not.toMatch(/AI 参考图|on-screen text|补拍/)
  })
})
