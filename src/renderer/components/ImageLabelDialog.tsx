import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'

interface Props {
  label: string
  onSubmit(label: string): void
  onClose(): void
}

export function ImageLabelDialog({ label, onSubmit, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(label)
  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} aria-label={t('imageLabel')}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(value.trim())
          onClose()
        }}
      >
        <h2>{t('imageLabel')}</h2>
        <input
          autoFocus
          aria-label={t('imageLabel')}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <footer>
          <button type="button" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="submit" className="primary">
            {t('ok')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
