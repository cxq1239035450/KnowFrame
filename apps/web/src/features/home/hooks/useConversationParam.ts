/**
 * @file 首页当前会话地址参数
 * @description 把正在查看的 Agent 会话保存在 URL 查询参数 conversation 中，刷新页面或分享链接后仍打开同一会话。
 */
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

const PARAM = 'conversation'

export function useConversationParam(): [string | undefined, (id: string | undefined) => void] {
  const [params, setParams] = useSearchParams()
  const setConversation = useCallback(
    (id: string | undefined) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        if (id) next.set(PARAM, id)
        else next.delete(PARAM)
        return next
      }),
    [setParams],
  )
  return [params.get(PARAM) ?? undefined, setConversation]
}
