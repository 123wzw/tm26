import { useState, useCallback, useRef } from 'react'
import { Search, Music, Upload, AlertCircle, CheckCircle, Music2, Zap, Clock } from 'lucide-react'
import { querySimilar, uploadAudio, getAudioStatus, getAudioFingerprint } from '../services/api'
import WaveformComparison from '../components/WaveformComparison'

const MAX_FINGERPRINT_DISPLAY = 200

export default function QueryPage() {
  const [mode, setMode] = useState('fingerprint')
  const [fingerprintInput, setFingerprintInput] = useState('')
  const [threshold, setThreshold] = useState(0.5)
  const [limit, setLimit] = useState(5)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState([])
  const [fromCache, setFromCache] = useState(false)
  const [queryTime, setQueryTime] = useState(0)
  const [selectedResult, setSelectedResult] = useState(null)
  const [error, setError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [extractedFingerprint, setExtractedFingerprint] = useState(null)
  const [fingerprintLength, setFingerprintLength] = useState(0)
  const fileInputRef = useRef(null)

  const parseFingerprint = (text) => {
    try {
      const cleaned = text.replace(/\s/g, '')
      if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
        return JSON.parse(cleaned)
      }
      return cleaned.split(',').map((s) => parseInt(s.trim())).filter((n) => !isNaN(n))
    } catch (e) {
      throw new Error('指纹格式不正确，请输入逗号分隔的数字数组')
    }
  }

  const handleSearch = async () => {
    setError(null)
    setResults([])

    try {
      let fingerprint
      if (mode === 'fingerprint') {
        if (!fingerprintInput.trim()) {
          setError('请输入指纹')
          return
        }
        try {
          fingerprint = parseFingerprint(fingerprintInput)
        } catch (e) {
          setError(e.message)
          return
        }
      } else if (mode === 'upload' && extractedFingerprint) {
        fingerprint = extractedFingerprint
      } else {
        setError('请先上传音频或输入指纹')
        return
      }

      if (!fingerprint || fingerprint.length === 0) {
        setError('指纹不能为空')
        return
      }

      setSearching(true)
      setSelectedResult(null)
      setFromCache(false)
      setQueryTime(0)

      const startTime = Date.now()

      const response = await querySimilar(fingerprint, threshold, limit)
      setResults(response.data.results || [])
      setFromCache(response.data.from_cache || false)
      setQueryTime(Date.now() - startTime)

      if (response.data.results?.length > 0) {
        setSelectedResult({
          ...response.data.results[0],
          query_filename: '查询音频',
        })
      }
    } catch (err) {
      setError(err.response?.data?.error || '查询失败')
    } finally {
      setSearching(false)
    }
  }

  const handleFile = useCallback(async (file) => {
    setError(null)
    setResults([])
    setExtractedFingerprint(null)
    setFingerprintLength(0)

    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf('.'))
    const allowedExtensions = ['.mp3', '.wav']
    if (!allowedExtensions.includes(ext)) {
      setError(`不支持的文件格式。仅支持: ${allowedExtensions.join(', ')}`)
      return
    }

    const maxSize = 100 * 1024 * 1024
    if (file.size > maxSize) {
      setError('文件过大。最大支持 100MB')
      return
    }

    setUploading(true)
    setUploadProgress(0)

    try {
      const uploadResponse = await uploadAudio(file, setUploadProgress)
      const audioId = uploadResponse.data.audio_id

      let status = 'pending'
      let fingerprint = null
      const startTime = Date.now()
      const timeout = 300000

      while (status !== 'completed' && status !== 'failed' && Date.now() - startTime < timeout) {
        await new Promise(resolve => setTimeout(resolve, 2000))
        try {
          const statusResponse = await getAudioStatus(audioId)
          status = statusResponse.data.status

          if (status === 'completed') {
            const fpResponse = await getAudioFingerprint(audioId)
            fingerprint = fpResponse.data.fingerprint
            setExtractedFingerprint(fingerprint)
            setFingerprintLength(fingerprint.length)
            const display = fingerprint.slice(0, MAX_FINGERPRINT_DISPLAY)
            setFingerprintInput(
              fingerprint.length > MAX_FINGERPRINT_DISPLAY
                ? JSON.stringify(display) + ', ...'
                : JSON.stringify(fingerprint)
            )
          }
        } catch (err) {
          console.error('Status check error:', err)
        }
      }

      if (status === 'failed') {
        setError('音频处理失败')
      } else if (!fingerprint) {
        setError('获取指纹超时，请稍后重试')
      }
    } catch (err) {
      setError(err.response?.data?.error || '上传失败')
    } finally {
      setUploading(false)
    }
  }, [])

  const handleFileInput = (e) => {
    const files = e.target.files
    if (files && files.length > 0) {
      handleFile(files[0])
    }
  }

  const formatDate = (timestamp) => {
    if (!timestamp) return '-'
    return new Date(timestamp * 1000).toLocaleString('zh-CN')
  }

  const getSimilarityColor = (similarity) => {
    if (similarity >= 0.9) return 'text-green-600'
    if (similarity >= 0.7) return 'text-blue-600'
    if (similarity >= 0.5) return 'text-yellow-600'
    return 'text-gray-600'
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">相似音频查询</h1>
        <p className="text-gray-600">输入指纹或上传音频，查找相似的音频文件</p>
      </div>

      <div className="flex justify-center mb-6">
        <div className="inline-flex bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setMode('fingerprint')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              mode === 'fingerprint'
                ? 'bg-white text-blue-600 shadow'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span className="flex items-center space-x-2">
              <Search className="h-4 w-4" />
              <span>输入指纹</span>
            </span>
          </button>
          <button
            onClick={() => setMode('upload')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              mode === 'upload'
                ? 'bg-white text-blue-600 shadow'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span className="flex items-center space-x-2">
              <Upload className="h-4 w-4" />
              <span>上传音频</span>
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-3">
          <AlertCircle className="h-5 w-5 text-red-500" />
          <span className="text-red-700">{error}</span>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-6 mb-8">
        {mode === 'fingerprint' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                指纹数据
              </label>
              <textarea
                value={fingerprintInput}
                onChange={(e) => setFingerprintInput(e.target.value)}
                placeholder="输入指纹数组，例如: [12345, 67890, ...] 或 12345, 67890, ..."
                className="w-full h-32 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none font-mono text-sm"
                disabled={searching}
              />
              <p className="mt-1 text-sm text-gray-500">
                支持 JSON 数组格式或逗号分隔的数字列表
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-gray-50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav"
                onChange={handleFileInput}
                className="hidden"
              />
              {uploading ? (
                <div className="space-y-3">
                  <Music className="h-12 w-12 mx-auto text-blue-500 animate-bounce" />
                  <p className="text-gray-700">正在处理...</p>
                  <div className="max-w-md mx-auto">
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-blue-500 h-2 rounded-full transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">{uploadProgress}%</p>
                  </div>
                </div>
              ) : extractedFingerprint ? (
                <div className="space-y-2">
                  <CheckCircle className="h-12 w-12 mx-auto text-green-500" />
                  <p className="text-gray-700">指纹已提取</p>
                  <p className="text-sm text-gray-500">
                    共 {fingerprintLength} 个特征点
                    {fingerprintLength > MAX_FINGERPRINT_DISPLAY && (
                      <span className="text-amber-600 ml-1">
                        (显示前 {MAX_FINGERPRINT_DISPLAY} 个)
                      </span>
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="h-12 w-12 mx-auto text-gray-400" />
                  <p className="text-gray-700">点击上传音频文件</p>
                  <p className="text-sm text-gray-500">支持 MP3、WAV 格式，最大 100MB</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              相似度阈值
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-gray-500">
              <span>0</span>
              <span className="font-medium text-blue-600">{threshold}</span>
              <span>1</span>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              返回结果数量 (Top N)
            </label>
            <input
              type="number"
              min="1"
              max="20"
              value={limit}
              onChange={(e) => setLimit(Math.max(1, Math.min(20, parseInt(e.target.value) || 5))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
        </div>

        <button
          onClick={handleSearch}
          disabled={searching || uploading}
          className="w-full mt-6 px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2"
        >
          {searching ? (
            <>
              <Search className="h-5 w-5 animate-spin" />
              <span>查询中...</span>
            </>
          ) : (
            <>
              <Search className="h-5 w-5" />
              <span>查询相似音频</span>
            </>
          )}
        </button>
      </div>

      {results.length > 0 && (
        <div className="mt-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-gray-900 flex items-center space-x-2">
              <Music2 className="h-6 w-6 text-blue-600" />
              <span>查询结果</span>
              <span className="text-sm font-normal text-gray-500">
                ({results.length} 条结果)
              </span>
            </h2>
            <div className="flex items-center space-x-3">
              {fromCache && (
                <div className="flex items-center space-x-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-full text-sm border border-emerald-200">
                  <Zap className="h-4 w-4" />
                  <span>缓存命中</span>
                </div>
              )}
              {queryTime > 0 && (
                <div className="flex items-center space-x-1 text-sm text-gray-500">
                  <Clock className="h-4 w-4" />
                  <span>耗时 {queryTime}ms</span>
                </div>
              )}
            </div>
          </div>

          {selectedResult && <WaveformComparison result={selectedResult} />}

          <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden mt-6">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    排名
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    文件名
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    相似度
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    匹配片段
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    时长
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    上传时间
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {results.map((result, idx) => (
                  <tr
                    key={result.audio_id}
                    className={`cursor-pointer transition-colors ${
                      selectedResult?.audio_id === result.audio_id
                        ? 'bg-blue-50'
                        : 'hover:bg-gray-50'
                    }`}
                    onClick={() => setSelectedResult({ ...result, query_filename: '查询音频' })}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold ${
                        idx === 0 ? 'bg-yellow-100 text-yellow-700' :
                        idx === 1 ? 'bg-gray-100 text-gray-600' :
                        idx === 2 ? 'bg-amber-100 text-amber-700' :
                        'bg-gray-50 text-gray-500'
                      }`}>
                        {idx + 1}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10 bg-blue-100 rounded-full flex items-center justify-center">
                          <Music className="h-5 w-5 text-blue-600" />
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">
                            {result.filename}
                          </div>
                          <div className="text-sm text-gray-500 font-mono text-xs">
                            {result.audio_id.slice(0, 8)}...
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center space-x-2">
                        <div className="w-24 bg-gray-200 rounded-full h-2">
                          <div
                            className={`h-2 rounded-full ${
                              result.similarity >= 0.9 ? 'bg-green-500' :
                              result.similarity >= 0.7 ? 'bg-blue-500' :
                              result.similarity >= 0.5 ? 'bg-yellow-500' :
                              'bg-gray-400'
                            }`}
                            style={{ width: `${result.similarity * 100}%` }}
                          />
                        </div>
                        <span className={`text-sm font-medium ${getSimilarityColor(result.similarity)}`}>
                          {(result.similarity * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center space-x-1">
                        {result.segments?.length > 0 ? (
                          <>
                            <span className="px-2 py-1 bg-blue-100 text-blue-700 text-xs font-medium rounded">
                              {result.segments.length} 个片段
                            </span>
                          </>
                        ) : (
                          <span className="text-gray-400 text-sm">-</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {result.target_duration ? (
                        <span>{result.target_duration.toFixed(1)}s</span>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {formatDate(result.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {results.length === 0 && !searching && !error && (
        <div className="mt-8 text-center py-12 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200">
          <Music2 className="h-12 w-12 mx-auto text-gray-300 mb-4" />
          <p className="text-gray-500">暂无匹配结果</p>
          <p className="text-sm text-gray-400 mt-1">尝试调整相似度阈值或上传更多音频</p>
        </div>
      )}
    </div>
  )
}
