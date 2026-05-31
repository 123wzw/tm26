package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"google.golang.org/protobuf/encoding/protojson"

	grpcclient "github.com/audio-fingerprint/api-gateway/internal/grpc"
)

type QueryHandler struct {
	grpcClient *grpcclient.Client
}

type QueryRequest struct {
	Fingerprint []uint32 `json:"fingerprint" binding:"required"`
	Threshold   float64  `json:"threshold"`
	Limit       int32    `json:"limit"`
}

func NewQueryHandler(grpcClient *grpcclient.Client) *QueryHandler {
	return &QueryHandler{
		grpcClient: grpcClient,
	}
}

func (h *QueryHandler) Query(c *gin.Context) {
	var req QueryRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request body"})
		return
	}

	if len(req.Fingerprint) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Fingerprint is required"})
		return
	}

	threshold := req.Threshold
	if threshold <= 0 {
		threshold = 0.5
	}

	limit := req.Limit
	if limit <= 0 {
		limit = 5
	}

	resp, err := h.grpcClient.QuerySimilarAudios(c.Request.Context(), req.Fingerprint, threshold, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to query similar audios"})
		return
	}

	marshaler := protojson.MarshalOptions{
		EmitUnpopulated: true,
		UseProtoNames:   true,
	}

	jsonBytes, err := marshaler.Marshal(resp)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to serialize response"})
		return
	}

	c.Data(http.StatusOK, "application/json", jsonBytes)
}

func (h *QueryHandler) GetFingerprint(c *gin.Context) {
	audioID := c.Param("id")
	if audioID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Audio ID is required"})
		return
	}

	resp, err := h.grpcClient.GetAudioFingerprint(c.Request.Context(), audioID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to get fingerprint"})
		return
	}

	marshaler := protojson.MarshalOptions{
		EmitUnpopulated: true,
		UseProtoNames:   true,
	}

	jsonBytes, err := marshaler.Marshal(resp)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to serialize response"})
		return
	}

	c.Data(http.StatusOK, "application/json", jsonBytes)
}

func (h *QueryHandler) GetStatus(c *gin.Context) {
	audioID := c.Param("id")
	if audioID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Audio ID is required"})
		return
	}

	resp, err := h.grpcClient.GetAudioStatus(c.Request.Context(), audioID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to get status"})
		return
	}

	marshaler := protojson.MarshalOptions{
		EmitUnpopulated: true,
		UseProtoNames:   true,
	}

	jsonBytes, err := marshaler.Marshal(resp)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to serialize response"})
		return
	}

	c.Data(http.StatusOK, "application/json", jsonBytes)
}
