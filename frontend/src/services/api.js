import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 600000,
  maxContentLength: 100 * 1024 * 1024,
  maxBodyLength: 100 * 1024 * 1024,
})

const CHUNK_SIZE = 5 * 1024 * 1024

function throttle(fn, interval) {
  let lastCall = 0
  return (...args) => {
    const now = Date.now()
    if (now - lastCall >= interval) {
      lastCall = now
      fn(...args)
    }
  }
}

export const uploadAudio = (file, onProgress) => {
  if (file.size <= CHUNK_SIZE) {
    return uploadSingle(file, onProgress)
  }
  return uploadChunked(file, onProgress)
}

function uploadSingle(file, onProgress) {
  const formData = new FormData()
  formData.append('file', file)

  const throttledProgress = onProgress ? throttle(onProgress, 200) : undefined

  return api.post('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (progressEvent) => {
      if (throttledProgress && progressEvent.total) {
        const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total)
        throttledProgress(percentCompleted)
      }
    },
  })
}

async function uploadChunked(file, onProgress) {
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE)
  const throttledProgress = onProgress ? throttle(onProgress, 200) : undefined

  const initResp = await api.post('/upload/init', {
    filename: file.name,
    file_size: file.size,
    total_chunks: totalChunks,
  })

  const { upload_id } = initResp.data

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_SIZE
    const end = Math.min(start + CHUNK_SIZE, file.size)
    const chunk = file.slice(start, end)

    const formData = new FormData()
    formData.append('file', chunk)
    formData.append('upload_id', upload_id)
    formData.append('chunk_index', chunkIndex)
    formData.append('total_chunks', totalChunks)

    await api.post('/upload/chunk', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
      onUploadProgress: (progressEvent) => {
        if (throttledProgress && progressEvent.total) {
          const chunkProgress = (progressEvent.loaded / progressEvent.total) * (100 / totalChunks)
          const totalProgress = Math.round(chunkIndex * (100 / totalChunks) + chunkProgress)
          throttledProgress(Math.min(totalProgress, 99))
        }
      },
    })
  }

  const completeResp = await api.post('/upload/complete', {
    upload_id,
    filename: file.name,
    file_size: file.size,
  })

  if (onProgress) onProgress(100)
  return completeResp
}

export const querySimilar = (fingerprint, threshold = 0.7, limit = 10) => {
  return api.post('/query', {
    fingerprint,
    threshold,
    limit,
  })
}

export const getAudioStatus = (audioId) => {
  return api.get(`/audio/${audioId}/status`)
}

export const getAudioFingerprint = (audioId) => {
  return api.get(`/audio/${audioId}/fingerprint`)
}

export const getHealth = () => {
  return api.get('/health')
}

export default api
