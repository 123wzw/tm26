import { useState, useCallback, useRef, useMemo } from 'react'
import { Upload, FileAudio, CheckCircle, AlertCircle, Clock, Copy, Check } from 'lucide-react'
import { uploadAudio, getAudioStatus } from '../services/api'

export default function UploadPage() {
  const [isDragOver, setIsDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [uploadResult, setUploadResult] = useState(null)
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(false)
  const fileInputRef = useRef(null)
  const statusPollRef = useRef(null)

  const allowedExtensions = ['.mp3', '.wav']
  const maxSize = 100 * 1024 * 1024

  const throttledSetProgress = useMemo(() => {
    let lastCall = 0
    return (val) => {
      const now = Date.now()
      if (now - lastCall >= 200) {
        lastCall = now
        setProgress(val)
      }
    }
  }, [])

  const validateFile = (file) => {
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf('.'))
    if (!allowedExtensions.includes(ext)) {
      throw new Error(`不支持的文件格式。仅支持: ${allowedExtensions.join(', ')}`)
    }
    const maxSize = 100 * 1024 * 1024
    if (file.size > maxSize) {
      throw new Error('文件过大。最大支持 100MB')
    }
    return true
  }

  const handleFile = useCallback(async (file) => {
    setError(null)
    setUploadResult(null)
    setStatus(null)

    try {
      validateFile(file)
    } catch (err) {
      setError(err.message)
      return
    }

    setUploading(true)
    setProgress(0)

    try {
      const response = await uploadAudio(file, throttledSetProgress)
      setUploadResult(response.data)

      statusPollRef.current = setInterval(async () => {
        try {
          const statusResponse = await getAudioStatus(response.data.audio_id)
          setStatus(statusResponse.data)
          if (statusResponse.data.status === 'completed' || statusResponse.data.status === 'failed') {
            clearInterval(statusPollRef.current)
          }
        } catch (err) {
          console.error('Failed to poll status:', err)
        }
      }, 2000)

    } catch (err) {
      setError(err.response?.data?.error || '上传失败')
    } finally {
      setUploading(false)
    }
  }, [])

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      handleFile(files[0])
    }
  }

  const handleFileInput = (e) => {
    const files = e.target.files
    if (files && files.length > 0) {
      handleFile(files[0])
    }
  }

  const handleClick = () => {
    fileInputRef.current?.click()
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return 'text-green-600 bg-green-100'
      case 'failed':
        return 'text-red-600 bg-red-100'
      case 'processing':
        return 'text-blue-600 bg-blue-100'
      default:
        return 'text-yellow-600 bg-yellow-100'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="h-5 w-5" />
      case 'failed':
        return <AlertCircle className="h-5 w-5" />
      case 'processing':
        return <Clock className="h-5 w-5 animate-spin" />
      default:
        return <Clock className="h-5 w-5" />
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">音频上传</h1>
        <p className="text-gray-600">支持 MP3 和 WAV 格式，最大 100MB</p>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-3">
          <AlertCircle className="h-5 w-5 text-red-500" />
          <span className="text-red-700">{error}</span>
        </div>
      )}

      <div
        className={`drop-zone border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all ${
          isDragOver
            ? 'border-blue-500 bg-blue-50'
            : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
        } ${uploading ? 'pointer-events-none opacity-60' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav"
          onChange={handleFileInput}
          className="hidden"
        />

        {uploading ? (
          <div className="space-y-4">
            <FileAudio className="h-16 w-16 mx-auto text-blue-500 animate-bounce" />
            <p className="text-lg font-medium text-gray-700">正在上传...</p>
            <div className="max-w-md mx-auto">
              <div className="w-full bg-gray-200 rounded-full h-3">
                <div
                  className="progress-bar bg-blue-500 h-3 rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-gray-500">{progress}%</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Upload className="h-16 w-16 mx-auto text-gray-400" />
            <div>
              <p className="text-lg font-medium text-gray-700">
                拖拽文件到此处，或点击选择
              </p>
              <p className="text-sm text-gray-500 mt-1">
                支持 {allowedExtensions.join(', ')} 格式
              </p>
            </div>
          </div>
        )}
      </div>

      {uploadResult && (
        <div className="mt-8 p-6 bg-white rounded-xl shadow-lg border border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center space-x-2">
            <CheckCircle className="h-5 w-5 text-green-500" />
            <span>上传成功</span>
          </h3>

          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-600">文件名</span>
              <span className="font-medium text-gray-900">{uploadResult.filename}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-600">文件大小</span>
              <span className="font-medium text-gray-900">
                {(uploadResult.file_size / 1024 / 1024).toFixed(2)} MB
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-600">音频 ID</span>
              <div className="flex items-center space-x-2">
                <code className="bg-gray-100 px-2 py-1 rounded text-sm font-mono">
                  {uploadResult.audio_id}
                </code>
                <button
                  onClick={() => copyToClipboard(uploadResult.audio_id)}
                  className="p-1 hover:bg-gray-200 rounded transition-colors"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-green-500" />
                  ) : (
                    <Copy className="h-4 w-4 text-gray-500" />
                  )}
                </button>
              </div>
            </div>

            {status && (
              <div className="flex justify-between items-center py-2">
                <span className="text-gray-600">处理状态</span>
                <span
                  className={`inline-flex items-center space-x-1 px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(
                    status.status
                  )}`}
                >
                  {getStatusIcon(status.status)}
                  <span>
                    {status.status === 'pending' && '等待处理'}
                    {status.status === 'processing' && '处理中'}
                    {status.status === 'completed' && '处理完成'}
                    {status.status === 'failed' && '处理失败'}
                  </span>
                </span>
              </div>
            )}

            {status?.error_message && (
              <div className="p-3 bg-red-50 rounded-lg">
                <p className="text-sm text-red-700">错误信息: {status.error_message}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
