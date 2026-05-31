package handlers

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/audio-fingerprint/api-gateway/internal/config"
	"github.com/audio-fingerprint/api-gateway/internal/rabbitmq"
)

type UploadHandler struct {
	config     *config.Config
	rabbitmq   *rabbitmq.Client
	uploadPath string
	mu         sync.Mutex
	uploads    map[string]*chunkedUpload
}

type chunkedUpload struct {
	UploadID    string
	Filename    string
	FileSize    int64
	TotalChunks int
	Chunks      map[int]string
	CreatedAt   time.Time
}

type UploadResponse struct {
	AudioID   string `json:"audio_id"`
	Filename  string `json:"filename"`
	FileSize  int64  `json:"file_size"`
	Status    string `json:"status"`
	CreatedAt int64  `json:"created_at"`
}

type InitUploadRequest struct {
	Filename    string `json:"filename" binding:"required"`
	FileSize    int64  `json:"file_size" binding:"required"`
	TotalChunks int    `json:"total_chunks" binding:"required,min=1"`
}

type InitUploadResponse struct {
	UploadID string `json:"upload_id"`
}

type CompleteUploadRequest struct {
	UploadID string `json:"upload_id" binding:"required"`
	Filename string `json:"filename" binding:"required"`
	FileSize int64  `json:"file_size" binding:"required"`
}

func NewUploadHandler(cfg *config.Config, mq *rabbitmq.Client) (*UploadHandler, error) {
	uploadPath := cfg.Storage.Path
	if err := os.MkdirAll(uploadPath, 0755); err != nil {
		return nil, fmt.Errorf("failed to create upload directory: %w", err)
	}

	return &UploadHandler{
		config:     cfg,
		rabbitmq:   mq,
		uploadPath: uploadPath,
		uploads:    make(map[string]*chunkedUpload),
	}, nil
}

func (h *UploadHandler) Upload(c *gin.Context) {
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No file uploaded"})
		return
	}
	defer file.Close()

	filename := header.Filename
	fileSize := header.Size

	if err := h.validateFile(filename, fileSize); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	audioID := uuid.New().String()
	ext := filepath.Ext(filename)
	storedFilename := fmt.Sprintf("%s%s", audioID, ext)
	storedPath := filepath.Join(h.uploadPath, storedFilename)

	out, err := os.Create(storedPath)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save file"})
		return
	}
	defer out.Close()

	written, err := io.Copy(out, file)
	if err != nil {
		os.Remove(storedPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save file"})
		return
	}

	if written != fileSize {
		os.Remove(storedPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "File size mismatch"})
		return
	}

	if err := h.publishTask(audioID, filename, fileSize, storedPath); err != nil {
		os.Remove(storedPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to queue task"})
		return
	}

	response := UploadResponse{
		AudioID:   audioID,
		Filename:  filename,
		FileSize:  fileSize,
		Status:    "pending",
		CreatedAt: time.Now().Unix(),
	}

	c.JSON(http.StatusAccepted, response)
}

func (h *UploadHandler) InitChunkedUpload(c *gin.Context) {
	var req InitUploadRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request body"})
		return
	}

	if err := h.validateFile(req.Filename, req.FileSize); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	uploadID := uuid.New().String()
	chunksDir := filepath.Join(h.uploadPath, ".chunks", uploadID)
	if err := os.MkdirAll(chunksDir, 0755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create chunk directory"})
		return
	}

	h.mu.Lock()
	h.uploads[uploadID] = &chunkedUpload{
		UploadID:    uploadID,
		Filename:    req.Filename,
		FileSize:    req.FileSize,
		TotalChunks: req.TotalChunks,
		Chunks:      make(map[int]string),
		CreatedAt:   time.Now(),
	}
	h.mu.Unlock()

	c.JSON(http.StatusOK, InitUploadResponse{UploadID: uploadID})
}

func (h *UploadHandler) UploadChunk(c *gin.Context) {
	uploadID := c.PostForm("upload_id")
	if uploadID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "upload_id is required"})
		return
	}

	var chunkIndex int
	if _, err := fmt.Sscanf(c.PostForm("chunk_index"), "%d", &chunkIndex); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "chunk_index is required"})
		return
	}

	h.mu.Lock()
	upload, exists := h.uploads[uploadID]
	h.mu.Unlock()

	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Upload session not found"})
		return
	}

	if chunkIndex < 0 || chunkIndex >= upload.TotalChunks {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid chunk index"})
		return
	}

	file, _, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No chunk file uploaded"})
		return
	}
	defer file.Close()

	chunkPath := filepath.Join(h.uploadPath, ".chunks", uploadID, fmt.Sprintf("chunk_%d", chunkIndex))
	out, err := os.Create(chunkPath)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save chunk"})
		return
	}
	defer out.Close()

	if _, err := io.Copy(out, file); err != nil {
		os.Remove(chunkPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save chunk"})
		return
	}

	h.mu.Lock()
	upload.Chunks[chunkIndex] = chunkPath
	h.mu.Unlock()

	c.JSON(http.StatusOK, gin.H{
		"upload_id":    uploadID,
		"chunk_index":  chunkIndex,
		"received":     len(upload.Chunks),
		"total_chunks": upload.TotalChunks,
	})
}

func (h *UploadHandler) CompleteChunkedUpload(c *gin.Context) {
	var req CompleteUploadRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request body"})
		return
	}

	h.mu.Lock()
	upload, exists := h.uploads[req.UploadID]
	h.mu.Unlock()

	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Upload session not found"})
		return
	}

	if len(upload.Chunks) != upload.TotalChunks {
		c.JSON(http.StatusBadRequest, gin.H{
			"error":          "Not all chunks received",
			"received":       len(upload.Chunks),
			"total_chunks":   upload.TotalChunks,
			"missing_chunks": h.getMissingChunks(upload),
		})
		return
	}

	audioID := uuid.New().String()
	ext := filepath.Ext(upload.Filename)
	storedFilename := fmt.Sprintf("%s%s", audioID, ext)
	storedPath := filepath.Join(h.uploadPath, storedFilename)

	out, err := os.Create(storedPath)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create final file"})
		return
	}

	var totalWritten int64
	for i := 0; i < upload.TotalChunks; i++ {
		chunkPath, exists := upload.Chunks[i]
		if !exists {
			out.Close()
			os.Remove(storedPath)
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Chunk %d missing", i)})
			return
		}

		chunkFile, err := os.Open(chunkPath)
		if err != nil {
			out.Close()
			os.Remove(storedPath)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to read chunk"})
			return
		}

		written, err := io.Copy(out, chunkFile)
		chunkFile.Close()
		if err != nil {
			out.Close()
			os.Remove(storedPath)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to merge chunks"})
			return
		}
		totalWritten += written
	}
	out.Close()

	chunksDir := filepath.Join(h.uploadPath, ".chunks", req.UploadID)
	os.RemoveAll(chunksDir)

	h.mu.Lock()
	delete(h.uploads, req.UploadID)
	h.mu.Unlock()

	if err := h.publishTask(audioID, upload.Filename, upload.FileSize, storedPath); err != nil {
		os.Remove(storedPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to queue task"})
		return
	}

	response := UploadResponse{
		AudioID:   audioID,
		Filename:  upload.Filename,
		FileSize:  upload.FileSize,
		Status:    "pending",
		CreatedAt: time.Now().Unix(),
	}

	c.JSON(http.StatusAccepted, response)
}

func (h *UploadHandler) validateFile(filename string, fileSize int64) error {
	ext := strings.ToLower(filepath.Ext(filename))
	allowed := false
	for _, allowedExt := range h.config.Storage.AllowedExtensions {
		if ext == allowedExt {
			allowed = true
			break
		}
	}
	if !allowed {
		return fmt.Errorf("file type not allowed. Allowed types: %v", h.config.Storage.AllowedExtensions)
	}

	if fileSize > h.config.Storage.MaxUploadSize {
		return fmt.Errorf("file too large. Max size: %d bytes", h.config.Storage.MaxUploadSize)
	}

	return nil
}

func (h *UploadHandler) publishTask(audioID, filename string, fileSize int64, storedPath string) error {
	task := &rabbitmq.AudioTaskMessage{
		AudioID:   audioID,
		FilePath:  storedPath,
		Filename:  filename,
		FileSize:  fileSize,
		CreatedAt: time.Now().Unix(),
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	return h.rabbitmq.PublishTask(ctx, task)
}

func (h *UploadHandler) getMissingChunks(upload *chunkedUpload) []int {
	var missing []int
	for i := 0; i < upload.TotalChunks; i++ {
		if _, exists := upload.Chunks[i]; !exists {
			missing = append(missing, i)
		}
	}
	return missing
}

func (h *UploadHandler) CleanupStaleUploads() {
	h.mu.Lock()
	defer h.mu.Unlock()

	now := time.Now()
	for id, upload := range h.uploads {
		if now.Sub(upload.CreatedAt) > 2*time.Hour {
			chunksDir := filepath.Join(h.uploadPath, ".chunks", id)
			os.RemoveAll(chunksDir)
			delete(h.uploads, id)
		}
	}
}
