/**
 * @file 路由表
 * @description 所有路径都交给应用布局：布局按导航配置把已知页面（首页、情报中心、视频分析、视频工作室、生成视频、知识库、入库审批）放进页签并缓存，未知路径显示 404。
 */
import { createBrowserRouter } from 'react-router'
import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([{ path: '*', element: <AppLayout /> }])
