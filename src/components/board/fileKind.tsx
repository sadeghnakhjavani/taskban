import {
  FileArchive,
  FileAudio,
  FileCode,
  FileSpreadsheet,
  FileText,
  FileVideo,
  type LucideIcon,
  Paperclip,
  Presentation,
} from 'lucide-react'
import React from 'react'

import { cn } from '@/utilities/cn'

export type FileKind = { color: string; icon: LucideIcon; label: null | string }

/**
 * The icon for a non-image attachment, from its MIME type and stored filename: PDF, Word, Excel,
 * PowerPoint, archives, audio, video, text and code get their own; anything else is a paperclip.
 */
export const fileKind = (mime: null | string, filename: string): FileKind => {
  const m = (mime ?? '').toLowerCase()
  const ext = /\.([^./\\]{1,8})$/.exec(filename)?.[1]?.toLowerCase() ?? ''
  const label = ext ? ext.toUpperCase() : null
  const is = (re: RegExp, exts: string[]) => re.test(m) || exts.includes(ext)
  if (is(/pdf/, ['pdf'])) return { color: 'text-muted-foreground', icon: FileText, label: 'PDF' }
  if (is(/msword|wordprocessingml|opendocument\.text|rtf/, ['doc', 'docx', 'odt', 'rtf']))
    return { color: 'text-muted-foreground', icon: FileText, label: label ?? 'DOC' }
  if (is(/ms-excel|spreadsheetml|opendocument\.spreadsheet|csv/, ['xls', 'xlsx', 'ods', 'csv']))
    return { color: 'text-muted-foreground', icon: FileSpreadsheet, label: label ?? 'XLS' }
  if (is(/ms-powerpoint|presentationml|opendocument\.presentation/, ['ppt', 'pptx', 'odp']))
    return { color: 'text-muted-foreground', icon: Presentation, label: label ?? 'PPT' }
  if (is(/zip|rar|7z|tar|gzip|compressed/, ['zip', 'rar', '7z', 'tar', 'gz', 'tgz']))
    return { color: 'text-muted-foreground', icon: FileArchive, label }
  if (is(/^audio\//, ['mp3', 'wav', 'ogg', 'm4a', 'flac'])) return { color: 'text-muted-foreground', icon: FileAudio, label }
  if (is(/^video\//, ['mp4', 'mov', 'mkv', 'webm', 'avi'])) return { color: 'text-muted-foreground', icon: FileVideo, label }
  if (is(/json|xml|javascript|typescript|html|css/, ['json', 'xml', 'js', 'ts', 'html', 'css', 'py', 'sql']))
    return { color: 'text-muted-foreground', icon: FileCode, label }
  if (is(/^text\//, ['txt', 'md'])) return { color: 'text-muted-foreground', icon: FileText, label }
  return { color: 'text-muted-foreground/70', icon: Paperclip, label: null }
}

/** A non-image file's coloured type icon with its extension underneath. */
export const FileBadge: React.FC<{ className?: string; file: string; mimeType: null | string }> = ({ className, file, mimeType }) => {
  const { color, icon: Icon, label } = fileKind(mimeType, file)
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Icon aria-hidden className={cn('size-10', color, className)} strokeWidth={1.5} />
      {label && <span className={cn('text-[10px] font-medium tracking-wider', color)}>{label}</span>}
    </div>
  )
}
