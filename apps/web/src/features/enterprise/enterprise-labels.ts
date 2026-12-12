/**
 * @file 企业画像展示配置
 * @description 企业画像状态与置信度的中文名和标签颜色；纯配置，所有映射按枚举穷举。
 */
import { EnterpriseProfileStatus, PersonaConfidence } from '@knowframe/shared'

export interface TagMeta {
  label: string
  color: string
}

export const PROFILE_STATUS_META: Record<EnterpriseProfileStatus, TagMeta> = {
  [EnterpriseProfileStatus.GENERATING]: { label: '生成中', color: 'processing' },
  [EnterpriseProfileStatus.COMPLETED]: { label: '已完成', color: 'success' },
  [EnterpriseProfileStatus.FAILED]: { label: '失败', color: 'error' },
}

export const CONFIDENCE_META: Record<PersonaConfidence, TagMeta> = {
  [PersonaConfidence.LOW]: { label: '置信度低', color: 'orange' },
  [PersonaConfidence.MEDIUM]: { label: '置信度中', color: 'gold' },
  [PersonaConfidence.HIGH]: { label: '置信度高', color: 'green' },
}
