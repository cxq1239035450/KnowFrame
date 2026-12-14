/**
 * @file 产品三视图操作弹窗组
 * @description 聚合产品三视图面板的重新生成意见弹窗、历史版本回选弹窗与存入素材库弹窗。
 */
import {
  ProductViewSource,
  type ProductViewSet,
  type SaveAssetResult,
  type SaveToAssetLibraryRequest,
} from '@knowframe/shared'
import type React from 'react'
import { ProductViewHistoryModal } from './ProductViewHistoryModal'
import { RegenerateViewsModal } from './RegenerateViewsModal'
import { SaveToLibraryModal } from './SaveToLibraryModal'

interface Props {
  set: ProductViewSet
  busy: boolean
  regenerating: boolean
  generating: boolean
  showHistory: boolean
  selectingId: string | undefined
  savingToLibrary: boolean
  savingPending: boolean
  onSubmitGenerate: (note: string) => void
  onCloseRegenerate: () => void
  onSelectVersion: (viewId: string) => void
  onCloseHistory: () => void
  onSubmitSaveToLibrary: (body: SaveToAssetLibraryRequest) => Promise<SaveAssetResult>
  onCloseSaveToLibrary: () => void
}

export function ProductViewsModals({
  set,
  busy,
  regenerating,
  generating,
  showHistory,
  selectingId,
  savingToLibrary,
  savingPending,
  onSubmitGenerate,
  onCloseRegenerate,
  onSelectVersion,
  onCloseHistory,
  onSubmitSaveToLibrary,
  onCloseSaveToLibrary,
}: Props): React.JSX.Element {
  return (
    <>
      {set.current && (
        <SaveToLibraryModal
          open={savingToLibrary}
          title="把当前三视图存入素材库"
          namePlaceholder="留空时按任务标题与版本命名"
          fixedAuthenticity={
            set.current.source === ProductViewSource.GENERATED
              ? 'AI 生成（由 Agent 生成的设定图）'
              : undefined
          }
          submitting={savingPending}
          onSubmit={onSubmitSaveToLibrary}
          onClose={onCloseSaveToLibrary}
        />
      )}
      <RegenerateViewsModal
        open={regenerating}
        submitting={generating}
        onSubmit={onSubmitGenerate}
        onClose={onCloseRegenerate}
      />
      <ProductViewHistoryModal
        set={set}
        open={showHistory}
        disabled={busy}
        selectingId={selectingId}
        onSelect={onSelectVersion}
        onClose={onCloseHistory}
      />
    </>
  )
}
