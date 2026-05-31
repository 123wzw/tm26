import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
    RABBITMQ_QUEUE = os.getenv("RABBITMQ_QUEUE", "audio_fingerprint_tasks")
    RABBITMQ_EXCHANGE = os.getenv("RABBITMQ_EXCHANGE", "audio_fingerprint")

    POSTGRES_HOST = os.getenv("POSTGRES_HOST", "localhost")
    POSTGRES_PORT = int(os.getenv("POSTGRES_PORT", "5432"))
    POSTGRES_USER = os.getenv("POSTGRES_USER", "audio")
    POSTGRES_PASSWORD = os.getenv("POSTGRES_PASSWORD", "audio123")
    POSTGRES_DB = os.getenv("POSTGRES_DB", "audio_fingerprint")

    GRPC_HOST = os.getenv("GRPC_HOST", "0.0.0.0")
    GRPC_PORT = int(os.getenv("GRPC_PORT", "50051"))

    REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
    REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))
    REDIS_DB = int(os.getenv("REDIS_DB", "0"))
    REDIS_CACHE_TTL = int(os.getenv("REDIS_CACHE_TTL", "3600"))
    REDIS_ENABLED = os.getenv("REDIS_ENABLED", "true").lower() == "true"

    CHROMAPRINT_ALGORITHM = os.getenv("CHROMAPRINT_ALGORITHM", "chromaprint")
    CHROMAPRINT_VERSION = int(os.getenv("CHROMAPRINT_VERSION", "1"))

    @property
    def postgres_dsn(self):
        return f"host={self.POSTGRES_HOST} port={self.POSTGRES_PORT} dbname={self.POSTGRES_DB} user={self.POSTGRES_USER} password={self.POSTGRES_PASSWORD}"


config = Config()
