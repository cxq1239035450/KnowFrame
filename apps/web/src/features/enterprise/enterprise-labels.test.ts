/**
 * @file 企业画像展示配置与地址参数测试
 * @description 覆盖画像状态与置信度映射，以及标签页解析（非法值回落到画像）。
 */
import { EnterpriseProfileStatus, PersonaConfidence } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { CONFIDENCE_META, PROFILE_STATUS_META } from './enterprise-labels'
import { ENTERPRISE_TABS, parseEnterpriseTab } from './hooks/useEnterpriseParams'

describe('enterprise-labels', () => {
  it('画像状态与置信度覆盖全部枚举值', () => {
    expect(Object.keys(PROFILE_STATUS_META)).toEqual(Object.values(EnterpriseProfileStatus))
    expect(Object.keys(CONFIDENCE_META)).toEqual(Object.values(PersonaConfidence))
  })
})

describe('parseEnterpriseTab', () => {
  it('仅保留画像标签页，非法值或缺省时回落到画像', () => {
    ENTERPRISE_TABS.forEach(tab => expect(parseEnterpriseTab(tab)).toBe(tab))
    expect(parseEnterpriseTab(null)).toBe('profile')
    expect(parseEnterpriseTab('matches')).toBe('profile')
    expect(parseEnterpriseTab('bogus')).toBe('profile')
  })
})
