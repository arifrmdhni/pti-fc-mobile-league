'use client'

import { useEffect, useRef } from 'react'
import { ScrollText, X } from 'lucide-react'

const RULES = [
  'Jeda pertandingan berlaku selama 2 hari.',
  'Setiap pemain yang menjadi Home wajib mengaktifkan Mode Extra Time dan Penalty di setiap pertandingan, agar tidak ada hasil seri di waktu normal 90 menit.',
  'Tim yang berhak melangkah ke babak berikutnya adalah tim yang mengantongi 2 kemenangan.',
  'Jika masing-masing tim mengantongi kemenangan, pertandingan dilanjutkan ke babak ke-3 untuk menentukan tim yang mengantongi 2 kemenangan dan berhak melaju ke babak berikutnya.',
  'Jika salah satu tim sengaja mengulur waktu sementara lawan sudah mengajak untuk segera bertanding, dan hingga batas waktu yang ditentukan pertandingan tidak terjadi, keputusan mendiskualifikasi tim berada pada keputusan mutlak panitia.',
]

export function PreseasonRulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = setTimeout(() => dialogRef.current?.focus(), 0)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="preseason-rules-title"
        tabIndex={-1}
        className="flex max-h-[min(90vh,640px)] w-full max-w-lg flex-col rounded-2xl border border-white/10 bg-[#0d151d] shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/8 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#b6e640]/15 text-[#b6e640]">
              <ScrollText size={17} />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#b6e640]">Pra-Musim · Season 2</p>
              <h2 id="preseason-rules-title" className="text-sm font-bold">
                Rule Pertandingan Pra Musim
              </h2>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-white/40 transition hover:text-white">
            <X size={16} />
          </button>
        </div>

        <ol className="min-h-0 flex-1 divide-y divide-white/6 overflow-y-auto px-5 sm:px-6">
          {RULES.map((rule, index) => (
            <li key={index} className="flex gap-4 py-3.5">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-[#b6e640]/12 font-mono text-[11px] font-bold text-[#b6e640]">
                {index + 1}
              </span>
              <p className="text-xs leading-relaxed text-white/70">{rule}</p>
            </li>
          ))}
        </ol>

        <div className="border-t border-white/8 p-4 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg bg-[#b6e640] py-2 text-xs font-black uppercase tracking-wider text-[#0b1118] transition hover:bg-[#c4ef5b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6e640]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d151d]"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  )
}
