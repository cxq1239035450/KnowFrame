/**
 * @file 参考图片选择状态
 * @description 管理生成表单中选中的参考图片：预处理（校验与压缩）、本地预览地址的创建与释放、错误提示与移除。
 */
import { useCallback, useEffect, useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { type PreparedImage, prepareImage } from '../image-prepare'

export interface SelectedImage extends PreparedImage {
  /** 本地预览地址（object URL），图片更换或组件卸载时释放 */
  url: string
}

export interface PreparedImageState {
  image: SelectedImage | undefined
  error: string | undefined
  preparing: boolean
  select: (file: File) => Promise<void>
  clear: () => void
}

export function usePreparedImage(): PreparedImageState {
  const [image, setImage] = useState<SelectedImage>()
  const [error, setError] = useState<string>()
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    if (!image) return undefined
    const { url } = image
    return () => URL.revokeObjectURL(url)
  }, [image])

  const select = useCallback(async (file: File) => {
    setError(undefined)
    setPreparing(true)
    try {
      const prepared = await prepareImage(file)
      setImage({ ...prepared, url: URL.createObjectURL(prepared.blob) })
    } catch (reason) {
      setImage(undefined)
      setError(`图片无法使用：${getErrorMessage(reason)}`)
    } finally {
      setPreparing(false)
    }
  }, [])

  const clear = useCallback(() => {
    setImage(undefined)
    setError(undefined)
  }, [])

  return { image, error, preparing, select, clear }
}
