/**
 * @file 脚本预览展示测试
 * @description 验证分镜顺序、时间码、字幕和提示词信息，以及没有分镜的旧任务回退。
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ScriptPreview } from './ScriptPreview'

const script = {
  title: '脚本标题',
  script: '脚本正文',
  videoPrompt: '明亮自然光',
  negativePrompt: '避免过曝',
  shots: [
    { startSec: 0, endSec: 3.5, visual: '开头全景', caption: '产品演示' },
    { startSec: 3.5, endSec: 8, visual: '转入近景', caption: '' },
  ],
}

it('按分镜顺序呈现可读列表、时间码、字幕和负面提示词', () => {
  const html = renderToStaticMarkup(<ScriptPreview generation={script} />)
  expect(html).toContain('<ol')
  expect(html.match(/<li>/g)).toHaveLength(2)
  expect(html.indexOf('开头全景')).toBeLessThan(html.indexOf('转入近景'))
  expect(html).toContain('0s–3.5s')
  expect(html).toContain('3.5s–8s')
  expect(html).toContain('字幕 · 产品演示')
  expect(html).toContain('负面提示词')
  expect(html).toContain('避免过曝')
})

it('旧任务分镜为空时给出明确提示，无负面提示词时不展示空行', () => {
  const html = renderToStaticMarkup(
    <ScriptPreview generation={{ ...script, shots: [], negativePrompt: null }} />,
  )
  expect(html).toContain('暂无分镜')
  expect(html).not.toContain('负面提示词')
})
