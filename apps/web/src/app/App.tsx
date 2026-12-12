/**
 * @file 根组件
 * @description 注册全局 Provider：Ant Design 中文主题（统一品牌蓝、加深次要文字、占位文字、状态文字与浅底标签文字保证对比度、浅灰内容底与白色侧栏两层背景）、TanStack Query、企业工作空间校验与路由。
 */
import { App as AntApp, ConfigProvider, type ThemeConfig } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { queryClient } from '@/lib/query-client'
import { router } from './router'
import { WorkspaceGate } from './WorkspaceGate'

const BRAND_BLUE = '#255ee8'

// 默认的 45% 黑次要文字、25% 黑占位文字与浅色状态文字在白底上只有约 1.8:1–3.4:1，达不到 4.5:1
const THEME: ThemeConfig = {
  token: {
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
    colorText: '#182339',
    colorTextHeading: '#111e34',
    colorBorder: '#d6deea',
    colorBorderSecondary: '#e3e8f0',
    colorSplit: '#e9edf4',
    colorPrimary: BRAND_BLUE,
    colorInfo: BRAND_BLUE,
    colorLink: BRAND_BLUE,
    colorTextSecondary: '#5c6370',
    colorTextDescription: '#5c6370',
    colorTextPlaceholder: '#6e7480',
    colorTextTertiary: '#6e7480',
    colorSuccessText: '#237804',
    colorWarningText: '#995c00',
    colorErrorText: '#cf1322',
    colorBgLayout: '#f4f6fa',
    borderRadius: 8,
  },
  components: {
    Layout: { headerBg: '#ffffff', siderBg: '#ffffff', bodyBg: '#f4f6fa' },
    Menu: {
      itemHeight: 35,
      itemMarginBlock: 2,
      itemMarginInline: 0,
      itemBorderRadius: 7,
      iconSize: 16,
      iconMarginInlineEnd: 12,
      itemColor: '#41516a',
      itemHoverBg: '#f5f7fb',
      itemSelectedColor: '#1d54d4',
      itemSelectedBg: '#eaf1ff',
      subMenuItemBg: '#ffffff',
    },
    Button: { primaryShadow: 'none', defaultShadow: 'none', fontWeight: 500 },
    Table: {
      headerBg: '#f6f8fb',
      headerColor: '#4e5d74',
      headerSplitColor: 'transparent',
      rowHoverBg: '#f5f8ff',
      cellPaddingBlockSM: 11,
      cellPaddingInlineSM: 12,
    },
    Card: { headerHeightSM: 44, headerFontSizeSM: 15, bodyPaddingSM: 16, headerPaddingSM: 16 },
    Segmented: { trackBg: '#eef2f8', itemSelectedColor: '#164bbf', itemColor: '#52617a' },
    Tabs: { itemSelectedColor: '#1554c0', itemActiveColor: '#1554c0' },
    // 浅底标签的文字默认用 6 / 7 号色，换成同色系更深的一档，配色不变、文字达到 4.5:1
    Tag: {
      colorSuccess: '#237804',
      colorWarning: '#995c00',
      colorError: '#c41d1d',
      colorInfo: '#1554c0',
      blue7: '#1554c0',
      green7: '#237804',
      gold7: '#995c00',
      orange7: '#a34400',
      volcano7: '#ad2102',
      red7: '#a8071a',
      cyan7: '#006d75',
      purple7: '#391085',
      magenta7: '#9e1068',
      geekblue7: '#10239e',
      lime7: '#3f6600',
    },
  },
}

export function App(): React.JSX.Element {
  return (
    <ConfigProvider locale={zhCN} theme={THEME}>
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <WorkspaceGate>
            <RouterProvider router={router} />
          </WorkspaceGate>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  )
}
