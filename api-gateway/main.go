package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"

	"github.com/audio-fingerprint/api-gateway/internal/config"
	grpcclient "github.com/audio-fingerprint/api-gateway/internal/grpc"
	"github.com/audio-fingerprint/api-gateway/internal/handlers"
	"github.com/audio-fingerprint/api-gateway/internal/rabbitmq"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("Failed to load config: %v", err)
	}

	mqClient, err := rabbitmq.NewClient(cfg.RabbitMQ.URL, cfg.RabbitMQ.Queue, cfg.RabbitMQ.Exchange)
	if err != nil {
		log.Fatalf("Failed to create RabbitMQ client: %v", err)
	}
	defer mqClient.Close()
	log.Println("Connected to RabbitMQ successfully")

	grpcClient, err := grpcclient.NewClient(cfg.GRPC.WorkerAddr)
	if err != nil {
		log.Printf("Warning: Failed to connect to gRPC server: %v", err)
		log.Println("Will retry connection on first request...")
	} else {
		defer grpcClient.Close()
		log.Println("Connected to gRPC server successfully")
	}

	uploadHandler, err := handlers.NewUploadHandler(cfg, mqClient)
	if err != nil {
		log.Fatalf("Failed to create upload handler: %v", err)
	}

	queryHandler := handlers.NewQueryHandler(grpcClient)

	r := gin.Default()

	r.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"*"},
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}))

	r.MaxMultipartMemory = 32 << 20

	api := r.Group("/api")
	{
		api.POST("/upload", uploadHandler.Upload)
		api.POST("/upload/init", uploadHandler.InitChunkedUpload)
		api.POST("/upload/chunk", uploadHandler.UploadChunk)
		api.POST("/upload/complete", uploadHandler.CompleteChunkedUpload)

		api.POST("/query", queryHandler.Query)

		api.GET("/audio/:id/fingerprint", queryHandler.GetFingerprint)
		api.GET("/audio/:id/status", queryHandler.GetStatus)

		api.GET("/health", func(c *gin.Context) {
			c.JSON(200, gin.H{
				"status": "ok",
				"time":   time.Now().Unix(),
			})
		})
	}

	addr := fmt.Sprintf("%s:%s", cfg.Server.Host, cfg.Server.Port)
	srv := &http.Server{
		Addr:    addr,
		Handler: r,
	}

	go func() {
		log.Printf("API Gateway starting on %s", addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Failed to start server: %v", err)
		}
	}()

	go func() {
		ticker := time.NewTicker(30 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			uploadHandler.CleanupStaleUploads()
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("Shutting down server...")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Fatalf("Server forced to shutdown: %v", err)
	}

	log.Println("Server exited properly")
}
