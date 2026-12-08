import type { SaveState } from './useWorkspace'

const LABEL: Record<SaveState, string> = {
  idle: '',
  saving: '保存中…',
  saved: '自動保存しました',
  error: '保存できませんでした'
}

export function SaveIndicator({ state }: { state: SaveState }) {
  if (state === 'idle') return null
  return (
    <span
      className={state === 'error' ? 'text-[12px] text-danger' : 'text-[12px] text-faint'}
      role="status"
    >
      {LABEL[state]}
    </span>
  )
}
