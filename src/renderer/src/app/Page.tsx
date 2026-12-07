import type { ReactNode } from 'react'
import { cx } from '../components/ui'

/** 各画面の外枠（余白と最大幅をそろえる） */
export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('mx-auto w-full px-8 py-8', wide ? 'max-w-[1280px]' : 'max-w-[1120px]')}>
      {children}
    </div>
  )
}
