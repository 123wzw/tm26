import json
import logging
import os
import threading
import time
from typing import Optional

import pika
from pika.exceptions import AMQPConnectionError, AMQPChannelError, AMQPHeartbeatTimeout

from config import config
from database import Database
from fingerprint_extractor import FingerprintExtractor

logger = logging.getLogger(__name__)


class RabbitMQConsumer:
    def __init__(self, db: Database, extractor: FingerprintExtractor):
        self.db = db
        self.extractor = extractor
        self._connection: Optional[pika.BlockingConnection] = None
        self._channel: Optional[pika.channel.Channel] = None
        self._stop_event = threading.Event()
        self._reconnect_delay = 5
        self._processing_semaphore = threading.Semaphore(3)
        self._active_tasks = []

    def _connect(self):
        while not self._stop_event.is_set():
            try:
                logger.info(f"Connecting to RabbitMQ at {config.RABBITMQ_URL}")
                parameters = pika.URLParameters(config.RABBITMQ_URL)
                parameters.heartbeat = 600
                parameters.blocked_connection_timeout = 7200
                self._connection = pika.BlockingConnection(parameters)
                self._channel = self._connection.channel()

                self._channel.exchange_declare(
                    exchange=config.RABBITMQ_EXCHANGE,
                    exchange_type='direct',
                    durable=True
                )

                self._channel.queue_declare(
                    queue=config.RABBITMQ_QUEUE,
                    durable=True
                )

                self._channel.queue_bind(
                    queue=config.RABBITMQ_QUEUE,
                    exchange=config.RABBITMQ_EXCHANGE,
                    routing_key=config.RABBITMQ_QUEUE
                )

                self._channel.basic_qos(prefetch_count=3)

                logger.info("Connected to RabbitMQ successfully")
                return

            except (AMQPConnectionError, AMQPChannelError) as e:
                logger.error(f"Failed to connect to RabbitMQ: {e}")
                if self._stop_event.is_set():
                    break
                logger.info(f"Retrying in {self._reconnect_delay} seconds...")
                time.sleep(self._reconnect_delay)

    def _process_in_thread(self, ch, method, properties, body):
        self._processing_semaphore.acquire()
        task_thread = threading.Thread(
            target=self._process_message,
            args=(ch, method, body),
            daemon=True
        )
        task_thread.start()
        self._active_tasks.append(task_thread)

    def _process_message(self, ch, method, body):
        audio_id = None
        try:
            message = json.loads(body)
            audio_id = message.get('audio_id')
            file_path = message.get('file_path')
            filename = message.get('filename')
            file_size = message.get('file_size')

            logger.info(f"Processing audio: {audio_id}, file: {filename}")

            self.db.create_audio_metadata(audio_id, filename, file_size)

            if not os.path.exists(file_path):
                raise FileNotFoundError(f"Audio file not found: {file_path}")

            fingerprint, duration, metadata = self.extractor.extract(file_path)

            self.db.update_audio_metadata(
                audio_id,
                duration,
                metadata.get('sample_rate', 44100),
                metadata.get('channels', 2),
                metadata.get('bit_rate', 128000)
            )

            self.db.insert_fingerprint(audio_id, fingerprint, duration)

            try:
                os.remove(file_path)
                logger.info(f"Removed temporary file: {file_path}")
            except OSError as e:
                logger.warning(f"Failed to remove temporary file: {e}")

            try:
                ch.basic_ack(delivery_tag=method.delivery_tag)
            except Exception as ack_err:
                logger.error(f"Failed to ack message for {audio_id}: {ack_err}")

            logger.info(f"Successfully processed audio: {audio_id}")

        except Exception as e:
            logger.exception(f"Failed to process message: {e}")
            try:
                message = json.loads(body)
                audio_id = message.get('audio_id')
            except Exception:
                pass

            if audio_id:
                self.db.mark_failed(audio_id, str(e))

            try:
                ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)
            except Exception as nack_err:
                logger.error(f"Failed to nack message for {audio_id}: {nack_err}")

        finally:
            self._processing_semaphore.release()

    def _on_message(self, ch, method, properties, body):
        self._process_in_thread(ch, method, properties, body)

    def start(self):
        logger.info("Starting RabbitMQ consumer...")
        self._stop_event.clear()

        while not self._stop_event.is_set():
            try:
                self._connect()

                if self._stop_event.is_set():
                    break

                self._channel.basic_consume(
                    queue=config.RABBITMQ_QUEUE,
                    on_message_callback=self._on_message
                )

                logger.info("Started consuming messages from RabbitMQ")

                while not self._stop_event.is_set():
                    try:
                        self._connection.process_data_events(time_limit=1)
                    except Exception:
                        break

            except (AMQPConnectionError, AMQPChannelError, AMQPHeartbeatTimeout) as e:
                if self._stop_event.is_set():
                    break
                logger.error(f"RabbitMQ connection lost: {e}")
                self._wait_for_active_tasks()
                logger.info(f"Reconnecting in {self._reconnect_delay} seconds...")
                time.sleep(self._reconnect_delay)
            except Exception as e:
                logger.exception(f"Unexpected error in consumer: {e}")
                if self._stop_event.is_set():
                    break
                self._wait_for_active_tasks()
                time.sleep(self._reconnect_delay)

        self._wait_for_active_tasks()
        logger.info("RabbitMQ consumer stopped")

    def _wait_for_active_tasks(self, timeout=30):
        self._active_tasks = [t for t in self._active_tasks if t.is_alive()]
        for t in self._active_tasks:
            t.join(timeout=timeout)
        self._active_tasks = [t for t in self._active_tasks if t.is_alive()]

    def stop(self):
        logger.info("Stopping RabbitMQ consumer...")
        self._stop_event.set()
        if self._connection and not self._connection.is_closed:
            try:
                self._connection.close()
            except Exception as e:
                logger.error(f"Error closing RabbitMQ connection: {e}")
