import { useEffect, useRef, useState } from 'react'
import type { TextQuestion } from '../editor/types'
import { t } from '../i18n'

interface Props extends TextQuestion {
  onClose(): void
}

/** Asks for some text. */
export function TextDialog({ title, value: initial, isLong, onSubmit, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(initial)
  useEffect(() => dialog.current?.showModal(), [])

  // Closing comes first, by the element: until then nothing else can have the focus.
  const close = () => dialog.current?.close()
  const submit = () => {
    onSubmit(value.trim())
    close()
  }
  const field = { autoFocus: true, 'aria-label': title, value }

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} aria-label={title}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <h2>{title}</h2>
        {isLong ? (
          <textarea
            {...field}
            rows={4}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              // As in most programs, Shift+Enter is for a new line.
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              submit()
            }}
          />
        ) : (
          <input {...field} onChange={(event) => setValue(event.target.value)} />
        )}
        <footer>
          <button type="button" onClick={close}>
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
