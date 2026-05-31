import { useRef, useEffect, useMemo } from 'react'

const TIME_PER_SUBFINGERPRINT = 0.125

function normalizeValue(value) {
  const normalized = (value & 0xFFFFFFFF) / 0xFFFFFFFF
  return Math.sin(normalized * Math.PI * 2) * 0.5 + 0.5
}

function formatTime(seconds) {
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`
  }
  const mins = Math.floor(seconds / 60)
  const secs = (seconds % 60).toFixed(1)
  return `${mins}:${secs.padStart(4, '0')}`
}

export default function WaveformComparison({ result }) {
  const canvasRef = useRef(null)
  const containerRef = useRef(null)

  const {
    query_fingerprint_preview = [],
    target_fingerprint_preview = [],
    segments = [],
    query_duration = 0,
    target_duration = 0,
    query_filename = '查询音频',
    target_filename,
    similarity = 0,
  } = result

  const queryData = useMemo(() => {
    return query_fingerprint_preview.map(normalizeValue)
  }, [query_fingerprint_preview])

  const targetData = useMemo(() => {
    return target_fingerprint_preview.map(normalizeValue)
  }, [target_fingerprint_preview])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const dpr = window.devicePixelRatio || 1
    const rect = container.getBoundingClientRect()
    const width = rect.width
    const height = 240

    canvas.width = width * dpr
    canvas.height = height * dpr
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    const ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)

    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, width, height)

    const padding = { top: 30, right: 20, bottom: 50, left: 60 }
    const graphWidth = width - padding.left - padding.right
    const trackHeight = (height - padding.top - padding.bottom - 20) / 2

    const drawWaveform = (data, yOffset, label, color, bgColor, duration) => {
      ctx.fillStyle = bgColor
      ctx.fillRect(padding.left, yOffset, graphWidth, trackHeight)

      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        const y = yOffset + (trackHeight / 4) * i
        ctx.beginPath()
        ctx.moveTo(padding.left, y)
        ctx.lineTo(width - padding.right, y)
        ctx.stroke()
      }

      if (data.length > 0) {
        const step = Math.max(1, Math.floor(data.length / graphWidth))

        ctx.beginPath()
        ctx.strokeStyle = color
        ctx.lineWidth = 1.5

        for (let x = 0; x < graphWidth; x++) {
          const dataIndex = Math.floor(x * data.length / graphWidth)
          const endIndex = Math.min(dataIndex + step, data.length)
          let sum = 0
          let count = 0
          for (let i = dataIndex; i < endIndex; i++) {
            sum += data[i]
            count++
          }
          const value = count > 0 ? sum / count : 0
          const y = yOffset + trackHeight - value * trackHeight

          if (x === 0) {
            ctx.moveTo(padding.left + x, y)
          } else {
            ctx.lineTo(padding.left + x, y)
          }
        }
        ctx.stroke()
      }

      ctx.fillStyle = '#1e293b'
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(label, padding.left, yOffset - 8)

      if (duration > 0) {
        ctx.fillStyle = '#64748b'
        ctx.font = '11px system-ui, -apple-system, sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText(formatTime(duration), width - padding.right, yOffset - 8)
      }
    }

    drawWaveform(
      queryData,
      padding.top,
      query_filename,
      '#3b82f6',
      '#eff6ff',
      query_duration
    )

    drawWaveform(
      targetData,
      padding.top + trackHeight + 20,
      target_filename,
      '#10b981',
      '#ecfdf5',
      target_duration
    )

    const maxPreviewLen = Math.max(queryData.length, targetData.length)
    const timeScale = maxPreviewLen > 0 ? graphWidth / maxPreviewLen : 1

    const segmentColors = [
      { fill: 'rgba(59, 130, 246, 0.3)', border: '#2563eb' },
      { fill: 'rgba(16, 185, 129, 0.3)', border: '#059669' },
      { fill: 'rgba(245, 158, 11, 0.3)', border: '#d97706' },
      { fill: 'rgba(239, 68, 68, 0.3)', border: '#dc2626' },
      { fill: 'rgba(139, 92, 246, 0.3)', border: '#7c3aed' },
    ]

    segments.forEach((seg, idx) => {
      const color = segmentColors[idx % segmentColors.length]

      const qStart = seg.query_start * timeScale
      const qEnd = (seg.query_end + 1) * timeScale
      const qWidth = Math.max(2, qEnd - qStart)
      const qY = padding.top + trackHeight * 0.1
      const qH = trackHeight * 0.8

      ctx.fillStyle = color.fill
      ctx.fillRect(padding.left + qStart, qY, qWidth, qH)
      ctx.strokeStyle = color.border
      ctx.lineWidth = 1
      ctx.strokeRect(padding.left + qStart, qY, qWidth, qH)

      const tStart = seg.target_start * timeScale
      const tEnd = (seg.target_end + 1) * timeScale
      const tWidth = Math.max(2, tEnd - tStart)
      const tY = padding.top + trackHeight + 20 + trackHeight * 0.1
      const tH = trackHeight * 0.8

      ctx.fillStyle = color.fill
      ctx.fillRect(padding.left + tStart, tY, tWidth, tH)
      ctx.strokeStyle = color.border
      ctx.lineWidth = 1
      ctx.strokeRect(padding.left + tStart, tY, tWidth, tH)

      ctx.strokeStyle = color.border
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(padding.left + qStart + qWidth / 2, qY + qH)
      ctx.lineTo(padding.left + tStart + tWidth / 2, tY)
      ctx.stroke()
      ctx.setLineDash([])

      const centerX = (padding.left + qStart + qWidth / 2 + padding.left + tStart + tWidth / 2) / 2
      const centerY = (qY + qH + tY) / 2

      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = color.border
      ctx.lineWidth = 1.5
      const labelText = `#${idx + 1} ${(seg.similarity * 100).toFixed(0)}%`
      ctx.font = 'bold 10px system-ui, -apple-system, sans-serif'
      const labelWidth = ctx.measureText(labelText).width + 8
      ctx.beginPath()
      ctx.roundRect(centerX - labelWidth / 2, centerY - 8, labelWidth, 16, 4)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = color.border
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(labelText, centerX, centerY)
    })

    ctx.fillStyle = '#64748b'
    ctx.font = '11px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'

    const timeStep = Math.max(1, Math.floor(maxPreviewLen / 5))
    for (let i = 0; i <= maxPreviewLen; i += timeStep) {
      const x = padding.left + i * timeScale
      const time = i * TIME_PER_SUBFINGERPRINT
      ctx.fillText(formatTime(time), x, height - 15)

      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, padding.top)
      ctx.lineTo(x, height - 35)
      ctx.stroke()
    }

    ctx.fillStyle = '#94a3b8'
    ctx.font = '10px system-ui, -apple-system, sans-serif'
    ctx.fillText('时间轴 (秒)', width / 2, height - 2)

    ctx.save()
    ctx.translate(15, height / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#64748b'
    ctx.fillText('指纹强度', 0, 0)
    ctx.restore()

  }, [queryData, targetData, segments, query_duration, target_duration, query_filename, target_filename])

  if (!queryData.length && !targetData.length) {
    return null
  }

  return (
    <div className="mt-6 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="flex -space-x-2">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center border-2 border-white">
              <span className="text-blue-600 text-xs font-bold">Q</span>
            </div>
            <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center border-2 border-white">
              <span className="text-emerald-600 text-xs font-bold">M</span>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">匹配片段时间轴对齐</h3>
            <p className="text-xs text-gray-500">
              {segments.length} 个匹配片段 · 总体相似度 {(similarity * 100).toFixed(1)}%
            </p>
          </div>
        </div>
        {segments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {segments.slice(0, 5).map((seg, idx) => (
              <div
                key={idx}
                className="px-2 py-1 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200"
              >
                #{idx + 1} {formatTime(seg.query_start * TIME_PER_SUBFINGERPRINT)} → {formatTime(seg.target_start * TIME_PER_SUBFINGERPRINT)}
              </div>
            ))}
          </div>
        )}
      </div>
      <div ref={containerRef} className="p-4">
        <canvas ref={canvasRef} className="w-full rounded-lg" />
      </div>
      {segments.length > 0 && (
        <div className="px-5 py-3 bg-gray-50 border-t border-gray-200">
          <div className="text-xs text-gray-500 space-y-1">
            <p>
              <span className="font-medium text-gray-700">图例说明：</span>
              上方波形 = 查询音频（蓝色），下方波形 = 匹配音频（绿色），
              彩色块 = 匹配的片段区域，虚线 = 片段对应关系
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
