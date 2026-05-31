.PHONY: build run tidy

build:
	go build -o api-gateway .

run:
	go run main.go

tidy:
	go mod tidy

proto:
	protoc --go_out=. --go_opt=paths=source_relative \
		--go-grpc_out=. --go-grpc_opt=paths=source_relative \
		../proto/fingerprint.proto
	mv fingerprint.pb.go proto/go/
	mv fingerprint_grpc.pb.go proto/go/
