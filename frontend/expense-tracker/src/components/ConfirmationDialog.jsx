import { useEffect, useRef } from 'react'
import './ConfirmationDialog.css'

function ConfirmationDialog({
  title,
  message,
  confirmLabel,
  variant = 'default',
  isBusy = false,
  errorMessage = '',
  onConfirm,
  onCancel,
}) {
  const confirmButtonRef = useRef(null)
  const confirmedRef = useRef(false)
  const isBusyRef = useRef(isBusy)

  useEffect(() => {
    isBusyRef.current = isBusy
  }, [isBusy])

  useEffect(() => {
    const previousFocus = document.activeElement
    confirmedRef.current = false
    confirmButtonRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isBusyRef.current) {
        event.preventDefault()
        onCancel()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      if (!confirmedRef.current) {
        previousFocus?.focus?.()
      }
    }
  }, [onCancel])

  return (
    <div
      className="confirm-overlay"
      onMouseDown={(event) => {
        if (!isBusy && event.target === event.currentTarget) {
          onCancel()
        }
      }}
    >
      <section
        className={`confirm-dialog ${variant === 'danger' ? 'confirm-dialog-danger' : ''}`}
        role={variant === 'danger' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
      >
        <span className="confirm-dialog-icon" aria-hidden="true">
          {variant === 'danger' ? '!' : '?'}
        </span>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p id="confirm-dialog-message">{message}</p>
        {errorMessage && <p className="confirm-dialog-error" role="alert">{errorMessage}</p>}
        <div className="confirm-dialog-actions">
          <button className="confirm-cancel-button" disabled={isBusy} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button
            ref={confirmButtonRef}
            className="confirm-action-button"
            disabled={isBusy}
            type="button"
            onClick={async () => {
              confirmedRef.current = true
              isBusyRef.current = true
              const succeeded = await onConfirm()
              isBusyRef.current = false
              if (succeeded === false) {
                confirmedRef.current = false
              }
            }}
          >
            {isBusy ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  )
}

export default ConfirmationDialog
