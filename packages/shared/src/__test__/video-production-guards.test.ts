/**
 * @file 视频生成前合规阻断规则测试
 * @description 校验外贸脚本中的“[待补充：…]”占位与“【需实拍素材】”标记能准确阻断付费镜头生成，且普通文案不受影响。
 */
import { describe, expect, it } from 'vitest'
import {
  findVideoProductionGuardIssue,
  hasVideoMissingMark,
  VIDEO_LIVE_FOOTAGE_MARK,
} from '../video-production-guards'

describe('video-production-guards', () => {
  it('识别全角与半角冒号的待补充占位', () => {
    expect(hasVideoMissingMark('正常文案')).toBe(false)
    expect(hasVideoMissingMark('产能：[待补充：月产台数]')).toBe(true)
    expect(hasVideoMissingMark('交期：[待补充: 标准交期]')).toBe(true)
  })

  it('按分镜、完整脚本、发布文案与需实拍素材标记给出准确阻断说明', () => {
    expect(
      findVideoProductionGuardIssue({
        script: '完整脚本无占位',
        publishCopy: '发布文案无占位',
        shots: [{ visual: '车间外景全景推进', caption: '现代化制造基地' }],
      }),
    ).toBeNull()

    expect(
      findVideoProductionGuardIssue({
        script: '正常脚本',
        shots: [
          { visual: '正常画面', caption: '首句' },
          { visual: '展示检测报告 [待补充：耐压测试数据]', caption: '严格检测' },
        ],
      }),
    ).toContain('镜头 2')

    expect(
      findVideoProductionGuardIssue({
        script: '公司拥有 [待补充：专利证书] 认证',
        shots: [{ visual: '正常画面', caption: '首句' }],
      }),
    ).toContain('完整脚本')

    expect(
      findVideoProductionGuardIssue({
        script: '正常脚本',
        publishCopy: '欢迎询盘 [待补充：起订量]',
        shots: [{ visual: '正常画面', caption: '首句' }],
      }),
    ).toContain('发布文案')

    expect(
      findVideoProductionGuardIssue({
        script: '正常脚本',
        shots: [
          { visual: `${VIDEO_LIVE_FOOTAGE_MARK} 数控机床加工阀体实拍`, caption: '精密加工' },
        ],
      }),
    ).toContain('镜头 1')
  })
})
