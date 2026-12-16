/**
 * @file 镜头制作下一步
 * @description 根据素材预检、审核进度和建议处理情况决定下一步主操作，并判断是否可以跳过生成前审核直接查看生成计划。镜头就绪后，按调用场景返回合成预览或进入独立剪辑页。
 */
import { type ProductionStage, type productionBlock } from './production-stage'
import { reviewPrimaryAction } from './review-loop'

export interface ProductionControlsState {
  stage: ProductionStage
  move: (stage: ProductionStage) => void
  block: ReturnType<typeof productionBlock>
  current: boolean
  locked: boolean
  checking: boolean
  composing?: boolean
  reviewFailed?: boolean
  generating: boolean
  recover: boolean
  available: boolean
  canEdit: boolean
  modified: boolean
  renderGuardIssue?: string | null
  status?: string
  /** 已有审核结论（可能已过期） */
  reviewed?: boolean
  /** 最近一次审核结论为通过 */
  passed?: boolean
  /** 最近一次审核中仍待处理的建议条数 */
  pendingSuggestions?: number
  /** 送审不可用的原因（素材图生成中、预检有错误） */
  reviewBlock?: string
  onReview: () => void
  onPreview: () => void
  onEdit: () => void
  simpleCompose?: boolean
}

export interface ProductionAction {
  title: string
  hint: string
  label?: string
  run?: () => void
  disabled?: boolean
  /** 主按钮不可用时的提示 */
  disabledReason?: string
}

/** 只差生成前审核（尚未审核或已过期）时，可以跳过审核直接打开只读生成计划 */
export function canSkipReview(p: ProductionControlsState): boolean {
  return (
    !p.current &&
    !p.block &&
    !p.locked &&
    !p.checking &&
    !p.generating &&
    !p.composing &&
    !p.renderGuardIssue &&
    p.available &&
    (p.stage === 'story' || p.stage === 'materials' || p.stage === 'review')
  )
}

/** 审核仍有效但未通过、还有待处理建议：先按建议优化再审核 */
export function reviewFirst(p: ProductionControlsState): boolean {
  return (
    p.stage === 'review' &&
    p.current &&
    !p.renderGuardIssue &&
    p.available &&
    reviewPrimaryAction({
      current: true,
      passed: Boolean(p.passed),
      pending: p.pendingSuggestions ?? 0,
    }) === 'review'
  )
}

export function nextProductionAction(p: ProductionControlsState): ProductionAction {
  const { stage, move, block } = p
  if (p.generating || p.composing)
    return {
      title: p.composing ? '正在合成视频' : '正在生成视频片段',
      hint: '任务在后台运行，离开页面后仍会继续。',
      ...(stage !== 'results' && { label: '查看进度', run: () => move('results') }),
    }
  if (p.checking)
    return {
      title: '正在审核',
      hint: '审核完成后会自动更新，可以先查看分镜。',
      ...(stage !== 'review' && { label: '查看审核进度', run: () => move('review') }),
    }
  if (stage === 'results' && p.canEdit && !p.recover)
    return {
      title: '镜头已就绪',
      hint: p.simpleCompose
        ? '返回画布核对镜头版本，即可合成并下载成片。'
        : '下一步在剪辑页选择镜头、调整字幕和声音并合成。',
      label: p.simpleCompose ? '返回合成预览' : '进入视频剪辑',
      run: p.onEdit,
    }
  if (block) {
    const assets = block.stage === 'assets'
    return {
      title: assets ? '确认产品素材' : '分镜需要调整',
      hint: block.reason,
      ...(stage !== block.stage && {
        label: assets ? '检查素材' : '检查分镜',
        run: () => move(block.stage),
      }),
    }
  }
  if (stage === 'assets')
    return {
      title: '产品图已确认',
      hint: '参考图可以选填。接下来核对分镜、时长和画质。',
      label: '核对分镜',
      run: () => move('story'),
    }
  if (stage === 'results' && p.recover && (!p.current || !p.available))
    return {
      title: '视频生成未完成',
      hint: '先核对审核状态与生成设置。',
      label: '查看审核',
      run: () => move('review'),
    }
  if (p.current) {
    if (p.renderGuardIssue)
      return {
        title: '生成前需处理外贸合规标注',
        hint: p.renderGuardIssue,
        ...(stage !== 'story' && { label: '去修改分镜', run: () => move('story') }),
      }
    if (!p.available)
      return { title: '生成服务不可用', hint: '视频生成服务暂不可用，请联系管理员。' }
    if (reviewFirst(p))
      return {
        title: `还有 ${p.pendingSuggestions ?? 0} 条审核建议待处理`,
        hint: '按建议优化后重新审核；不采纳的建议可以标为忽略，全部处理后即可生成镜头。',
        label: '重新审核',
        run: p.onReview,
        disabled: p.locked || Boolean(p.reviewBlock),
        disabledReason: p.reviewBlock,
      }
    const retry = stage === 'results' && p.recover
    return {
      title: retry ? '部分片段尚未完成' : '生成前审核已完成',
      hint: '先核对复用素材和计费秒数，最后确认才提交。',
      label: retry ? '检查生成计划' : stage === 'review' ? '生成镜头' : '查看生成计划',
      run: p.onPreview,
      disabled: p.locked,
    }
  }
  if (stage === 'results')
    return {
      title: '还没有可用的生成结果',
      hint: '核对分镜并提交审核后，就可以生成视频。',
      label: '核对分镜',
      run: () => move('story'),
    }
  if (stage === 'story' && !p.reviewFailed)
    return {
      title: '核对分镜和生成设置',
      hint: '下一步可让 Agent 补充 AI 画面参考图，也可以跳过直接提交审核。',
      label: '下一步：素材拓展',
      run: () => move('materials'),
    }
  const again = stage === 'review' && p.reviewed
  return {
    title: p.reviewFailed
      ? '审核未完成'
      : again
        ? '内容有变化，需要重新审核'
        : stage === 'materials'
          ? '素材拓展完成后提交审核'
          : '核对分镜和生成设置',
    hint:
      stage === 'materials'
        ? '素材拓展可以跳过。提交会保存当前内容并审核素材、脚本和运镜，不会生成付费视频。'
        : '提交会保存当前内容并审核素材、脚本和运镜，不会生成付费视频。',
    label: p.reviewFailed ? '重新提交审核' : again ? '重新审核' : '提交分镜审核',
    run: p.onReview,
    disabled: p.locked || Boolean(p.reviewBlock),
    disabledReason: p.reviewBlock,
  }
}
