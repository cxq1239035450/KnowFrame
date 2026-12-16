/**
 * @file 分镜运镜短标题
 * @description 只归纳画面描述中明确标出的运镜字段。中文与无法确定的英文保留原文，结果仅用于显示。
 */
const FIELD = /(?:\bcamera\s+movement|运镜(?:手法)?|镜头运动)\s*[:：]\s*/i
const NEXT =
  /(?:ending\s+state|end\s+frame|lighting|结束状态|结束画面|尾帧|光线|细节|声音|禁忌)\s*[:：]|[\r\n]/i

export function shotMovementTitle(visual: string): string | undefined {
  const marker = FIELD.exec(visual)
  if (!marker) return
  const movement = visual
    .slice(marker.index + marker[0].length)
    .split(NEXT, 1)[0]
    ?.trim()
    .replace(/[.。;；]+$/, '')
  if (!movement || /^[\u4e00-\u9fff]/.test(movement)) return movement || undefined

  const text = movement.toLowerCase().replace(/[-‐‑–]/g, ' ')
  if (/^(?:static|locked off|no movement)\b/.test(text)) return '固定机位'
  if (/\b(?:no|without|avoid)\b[^,.;]*\b(?:push|pull|dolly|arc|tilt)\b/.test(text)) return movement
  const pace = /\bslow(?:ly)?\b/.test(text)
    ? '缓慢'
    : /\b(?:steady|smooth)\b/.test(text)
      ? '平稳'
      : ''
  if (/\b(?:push|dolly) in\b/.test(text)) return pace + '推进'
  if (/\b(?:pull back|dolly out)\b/.test(text)) return pace + '拉远'
  if (/\b(?:upward tilt|tilt up)\b/.test(text)) return pace + '上摇'
  if (/\b(?:downward tilt|tilt down)\b/.test(text)) return pace + '下摇'
  if (/\barc\b/.test(text)) {
    const direction = text.includes('left to right')
      ? '从左向右'
      : text.includes('right to left')
        ? '从右向左'
        : ''
    const size = /\b(?:subtle|small|slight(?:ly)?)\b/.test(text) ? '小幅' : pace
    return direction + size + '弧移'
  }
  return movement
}
