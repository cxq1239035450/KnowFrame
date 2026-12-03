/**
 * @file 路由表
 * @description 定义页面路由：任务列表与详情、情报资料、知识库；根路径重定向到任务列表。
 */
import { createBrowserRouter, Navigate } from 'react-router'
import { IntelPage } from '@/pages/IntelPage'
import { KnowledgePage } from '@/pages/KnowledgePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { TaskDetailPage } from '@/pages/TaskDetailPage'
import { TaskListPage } from '@/pages/TaskListPage'
import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/tasks" replace /> },
      { path: 'tasks', element: <TaskListPage /> },
      { path: 'tasks/:id', element: <TaskDetailPage /> },
      { path: 'intel', element: <IntelPage /> },
      { path: 'knowledge', element: <KnowledgePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
