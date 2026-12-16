import { File, FileText, Image as ImageIcon, Activity, Waves, BarChart3, FileArchive } from 'lucide-react'

export function iconForType(type) {
  if (type === 'nmr-bruker' || type === 'nmr-varian' || type === 'mnova' || type === 'jcamp') return Activity
  if (type === 'ir-jasco') return Waves
  if (type === 'thermo-raw' || type === 'mzml') return BarChart3
  if (type === 'pdf') return FileText
  if (type === 'image') return ImageIcon
  if (type === 'zip') return FileArchive
  return File
}
