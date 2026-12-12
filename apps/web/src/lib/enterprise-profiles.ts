/**
 * @file 企业画像展示与查询键
 * @description 当前工作空间的企业名直接来自授权目录，知识库和审批页无需额外读取画像正文。
 */
import type { EnterpriseProfile } from '@knowframe/shared'
import { useMemo } from 'react'
import { useWorkspace } from './workspace-context'

export const enterpriseKeys = {
  profiles: ['enterprise-profiles'] as const,
  profile: (id: string) => [...enterpriseKeys.profiles, 'detail', id] as const,
  suggestion: (id: string) => [...enterpriseKeys.profiles, 'topic-suggestion', id] as const,
}

/** 画像显示名：生成完成后用企业名称，否则用官网 */
export function profileDisplayName(profile: {
  website: string
  content: Pick<NonNullable<EnterpriseProfile['content']>, 'name'> | null
}): string {
  return profile.content?.name || profile.website
}

/** 知识内容归属企业的显示文字：没有归属为通用内容 */
export function ownerLabel(profileId: string | null, names: ReadonlyMap<string, string>): string {
  if (!profileId) return '通用'
  return names.get(profileId) ?? '已删除的企业'
}

export function useProfileNames(): ReadonlyMap<string, string> {
  const { current } = useWorkspace()
  return useMemo(() => new Map([[current.id, current.name]]), [current.id, current.name])
}
