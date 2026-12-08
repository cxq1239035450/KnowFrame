/**
 * @file 路由表
 * @description 定义页面路由：首页（根路径）、情报中心、视频分析、视频生成与评分、知识库、入库审批。
 */
import { createBrowserRouter } from 'react-router'
import { HomePage } from '@/pages/HomePage'
import { IntelPage } from '@/pages/IntelPage'
import { KnowledgeApprovalsPage } from '@/pages/KnowledgeApprovalsPage'
import { KnowledgePage } from '@/pages/KnowledgePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { VideoAnalysisPage } from '@/pages/VideoAnalysisPage'
import { VideoStudioPage } from '@/pages/VideoStudioPage'
import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'intel', element: <IntelPage /> },
      { path: 'video-analysis', element: <VideoAnalysisPage /> },
      { path: 'video-studio', element: <VideoStudioPage /> },
      { path: 'knowledge', element: <KnowledgePage /> },
      { path: 'knowledge-approvals', element: <KnowledgeApprovalsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
