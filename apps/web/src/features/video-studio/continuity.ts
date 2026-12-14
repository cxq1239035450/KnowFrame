/**
 * @file 剪辑切点画面检查
 * @description 比较相邻版本的缩略采样，提示黑场和亮度变化，保留实际时间码供人工复核，不推断产品身份或修改评分。
 */
export function cutWarnings(left: Uint8ClampedArray, right: Uint8ClampedArray): string[] {
  const issues: string[] = []
  const mean = (bytes: Uint8ClampedArray): number => {
    let total = 0
    for (let i = 0; i < bytes.length; i += 4)
      total +=
        (bytes[i] ?? 0) * 0.2126 + (bytes[i + 1] ?? 0) * 0.7152 + (bytes[i + 2] ?? 0) * 0.0722
    return (total * 4) / bytes.length
  }
  const a = mean(left),
    b = mean(right)
  if (Math.min(a, b) < 10) issues.push('切点可能有黑帧')
  if (Math.abs(a - b) > 35) issues.push('两段亮度变化明显')
  return issues
}
