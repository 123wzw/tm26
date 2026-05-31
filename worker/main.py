import logging
import signal
import sys
import threading
import time

from config import config
from consumer import RabbitMQConsumer
from database import Database
from fingerprint_extractor import FingerprintExtractor
from grpc_service import GRPCServer

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class WorkerService:
    def __init__(self):
        self.db = Database()
        self.extractor = FingerprintExtractor()
        self.consumer = RabbitMQConsumer(self.db, self.extractor)
        self.grpc_server = GRPCServer(self.db)
        self._stop_event = threading.Event()

    def _signal_handler(self, signum, frame):
        logger.info(f"Received signal {signum}, shutting down...")
        self._stop_event.set()

    def start(self):
        logger.info("Starting Worker Service...")

        signal.signal(signal.SIGINT, self._signal_handler)
        signal.signal(signal.SIGTERM, self._signal_handler)

        try:
            self.db.connect()
            logger.info("Database connection established")
        except Exception as e:
            logger.error(f"Failed to connect to database: {e}")
            sys.exit(1)

        consumer_thread = threading.Thread(target=self._run_consumer, daemon=True)
        grpc_thread = threading.Thread(target=self._run_grpc, daemon=True)

        consumer_thread.start()
        grpc_thread.start()

        logger.info("Worker Service started successfully")

        try:
            while not self._stop_event.is_set():
                time.sleep(1)
        except KeyboardInterrupt:
            logger.info("Keyboard interrupt received")

        self.stop()

    def _run_consumer(self):
        try:
            self.consumer.start()
        except Exception as e:
            logger.error(f"Consumer failed: {e}")
            if not self._stop_event.is_set():
                self._stop_event.set()

    def _run_grpc(self):
        try:
            self.grpc_server.start()
            self.grpc_server.wait_for_termination()
        except Exception as e:
            logger.error(f"gRPC server failed: {e}")
            if not self._stop_event.is_set():
                self._stop_event.set()

    def stop(self):
        logger.info("Stopping Worker Service...")

        self._stop_event.set()

        try:
            self.consumer.stop()
        except Exception as e:
            logger.error(f"Error stopping consumer: {e}")

        try:
            self.grpc_server.stop()
        except Exception as e:
            logger.error(f"Error stopping gRPC server: {e}")

        try:
            self.db.close()
        except Exception as e:
            logger.error(f"Error closing database: {e}")

        logger.info("Worker Service stopped")


def main():
    worker = WorkerService()
    worker.start()


if __name__ == "__main__":
    main()
