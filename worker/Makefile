.PHONY: install run proto

install:
	pip install -r requirements.txt

run:
	python main.py

proto:
	python -m grpc_tools.protoc -I../proto \
		--python_out=./proto \
		--grpc_python_out=./proto \
		../proto/fingerprint.proto
