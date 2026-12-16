import { useRef } from 'react'
import { useAutoGrow } from './useAutoGrow'

export default function AutoTextarea({ value, className = '', ...props }) {
  const ref = useRef(null)
  useAutoGrow(ref, value)
  return <textarea ref={ref} value={value} className={`doc-textarea ${className}`.trim()} {...props} />
}
