.PHONY: up down install build run-all run-infra run-api run-worker run-frontend

up:
	docker-compose up -d

down:
	docker-compose down

install:
	@echo "Installing Go dependencies..."
	cd api-gateway && go mod tidy
	@echo "Installing Python dependencies..."
	cd worker && pip install -r requirements.txt
	@echo "Installing frontend dependencies..."
	cd frontend && npm install

build:
	@echo "Building Go API Gateway..."
	cd api-gateway && go build -o api-gateway .
	@echo "Building frontend..."
	cd frontend && npm run build

run-infra:
	docker-compose up -d postgres rabbitmq

run-api:
	cd api-gateway && go run main.go

run-worker:
	cd worker && python main.py

run-frontend:
	cd frontend && npm run dev

run-all: run-infra
	@echo "Starting all services..."
	@echo "API Gateway: http://localhost:8080"
	@echo "Frontend: http://localhost:3000"
	@echo "gRPC: localhost:50051"
	@echo "RabbitMQ Management: http://localhost:15672 (guest/guest)"
	@echo "PostgreSQL: localhost:5432 (audio/audio123)"
	@echo ""
	@echo "Run in separate terminals:"
	@echo "  make run-api"
	@echo "  make run-worker"
	@echo "  make run-frontend"
