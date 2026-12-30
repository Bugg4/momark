import { type FormEvent, useEffect, useRef, useState } from 'react'
import { t } from '../i18n'

interface Props {
  href: string
  text: string
  existing: boolean
  /** Returns false if the address is refused. */
  onSubmit(href: string, text: string): boolean
  onRemove(): void
  onClose(): void
}

/** "example.com" is meant as a website, "notes.md" as a file. */
function complete(address: string) {
  const trimmed = address.trim()
  if (/^[^\s/@]+@[^\s/@]+\.[a-z]{2,}$/i.test(trimmed)) return `mailto:${trimmed}`
  const isSite = /^(www\.|[a-z\d-]+(\.[a-z\d-]+)*\.(com|org|net|it|eu|io|edu|gov|info)([/?#]|$))/i.test(trimmed)
  return isSite ? `https://${trimmed}` : trimmed.replace(/ /g, '%20')
}

export function LinkDialog({ href, text, existing, onSubmit, onRemove, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [address, setAddress] = useState(href)
  const [label, setLabel] = useState(text)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => dialog.current?.showModal(), [])

  // By the element: until it is closed, nothing else can have the focus.
  const close = () => dialog.current?.close()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (address.trim() && onSubmit(complete(address), label.trim())) close()
    else setInvalid(true)
  }

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} aria-label={t('link')}>
      <form onSubmit={submit}>
        <h2>{t('link')}</h2>
        {!text && (
          <label>
            {t('linkText')}
            <input value={label} onChange={(event) => setLabel(event.target.value)} />
          </label>
        )}
        <label>
          {t('linkAddress')}
          <input
            autoFocus
            value={address}
            placeholder="www.example.com"
            spellCheck={false}
            aria-invalid={invalid}
            onChange={(event) => {
              setAddress(event.target.value)
              setInvalid(false)
            }}
          />
        </label>
        {invalid && <p className="error">{t('linkInvalid')}</p>}
        <footer>
          {existing && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                onRemove()
                close()
              }}
            >
              {t('removeLink')}
            </button>
          )}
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
