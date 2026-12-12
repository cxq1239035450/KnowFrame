/**
 * @file 企业画像页地址参数
 * @description 保留旧链接的标签页解析，只使用 create 参数控制新建弹窗，画像由当前工作空间指定。
 */
import { useSearchParams } from 'react-router'

export const ENTERPRISE_TABS = ['profile'] as const
export type EnterpriseTab = (typeof ENTERPRISE_TABS)[number]

export function parseEnterpriseTab(value: string | null): EnterpriseTab {
  return ENTERPRISE_TABS.find(tab => tab === value) ?? 'profile'
}

export function useEnterpriseParams(): {
  creating: boolean
  setCreating: (value: boolean) => void
} {
  const [params, setParams] = useSearchParams()
  return {
    creating: params.get('create') === '1',
    setCreating: value => void setParams(value ? { create: '1' } : {}, { replace: true }),
  }
}
