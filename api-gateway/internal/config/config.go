package config

import (
	"strings"

	"github.com/spf13/viper"
)

type Config struct {
	Server   ServerConfig
	RabbitMQ RabbitMQConfig
	GRPC     GRPCConfig
	Storage  StorageConfig
}

type ServerConfig struct {
	Port string
	Host string
}

type RabbitMQConfig struct {
	URL      string
	Queue    string
	Exchange string
}

type GRPCConfig struct {
	WorkerAddr string
}

type StorageConfig struct {
	Path              string
	MaxUploadSize     int64
	AllowedExtensions []string
}

func Load() (*Config, error) {
	viper.SetConfigFile(".env")
	viper.AutomaticEnv()

	if err := viper.ReadInConfig(); err != nil {
		return nil, err
	}

	extensions := strings.Split(viper.GetString("ALLOWED_EXTENSIONS"), ",")
	for i, ext := range extensions {
		extensions[i] = strings.TrimSpace(strings.ToLower(ext))
	}

	return &Config{
		Server: ServerConfig{
			Port: viper.GetString("SERVER_PORT"),
			Host: viper.GetString("SERVER_HOST"),
		},
		RabbitMQ: RabbitMQConfig{
			URL:      viper.GetString("RABBITMQ_URL"),
			Queue:    viper.GetString("RABBITMQ_QUEUE"),
			Exchange: viper.GetString("RABBITMQ_EXCHANGE"),
		},
		GRPC: GRPCConfig{
			WorkerAddr: viper.GetString("GRPC_WORKER_ADDR"),
		},
		Storage: StorageConfig{
			Path:              viper.GetString("STORAGE_PATH"),
			MaxUploadSize:     viper.GetInt64("MAX_UPLOAD_SIZE"),
			AllowedExtensions: extensions,
		},
	}, nil
}
