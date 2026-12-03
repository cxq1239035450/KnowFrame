/**
 * @file 任务接口与 Query hooks
 * @description 封装任务的列表、详情、创建与审核请求；进行中的任务自动轮询，审核提交后刷新相关缓存。
 */
import {
  type CreateReviewInput,
  type CreateTaskInput,
  pageResultSchema,
  ReviewSchema,
  type Task,
  type TaskListQuery,
  TaskSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { request } from '@/lib/request'
import { isTaskActive } from '../task-status'

const POLL_INTERVAL_MS = 3_000

const TaskPageSchema = pageResultSchema(TaskSchema)
const ReviewListSchema = z.array(ReviewSchema)

export const taskKeys = {
  all: ['tasks'] as const,
  list: (query: Partial<TaskListQuery>) => [...taskKeys.all, 'list', query] as const,
  detail: (id: string) => [...taskKeys.all, 'detail', id] as const,
  reviews: (id: string) => [...taskKeys.all, 'reviews', id] as const,
}

export function useTaskList(query: Partial<TaskListQuery>) {
  return useQuery({
    queryKey: taskKeys.list(query),
    queryFn: ({ signal }) => request('/tasks', { query, schema: TaskPageSchema, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => (state.data?.items.some(isTaskActive) ? POLL_INTERVAL_MS : false),
  })
}

export function useTask(id: string) {
  return useQuery({
    queryKey: taskKeys.detail(id),
    queryFn: ({ signal }) => request(`/tasks/${id}`, { schema: TaskSchema, signal }),
    refetchInterval: ({ state }) => (state.data && isTaskActive(state.data) ? POLL_INTERVAL_MS : false),
  })
}

export function useTaskReviews(id: string) {
  return useQuery({
    queryKey: taskKeys.reviews(id),
    queryFn: ({ signal }) => request(`/tasks/${id}/reviews`, { schema: ReviewListSchema, signal }),
  })
}

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) => request('/tasks', { method: 'POST', body: input, schema: TaskSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
  })
}

export function useSubmitReview(task: Pick<Task, 'id'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateReviewInput) =>
      request(`/tasks/${task.id}/reviews`, { method: 'POST', body: input, schema: ReviewSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
  })
}
