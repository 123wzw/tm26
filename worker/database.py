import logging
import threading
from contextlib import contextmanager
from typing import List, Optional, Tuple

import psycopg2
from psycopg2.extras import RealDictCursor

from config import config

logger = logging.getLogger(__name__)


class Database:
    def __init__(self):
        self.dsn = config.postgres_dsn
        self._local = threading.local()

    def _get_conn(self):
        if not hasattr(self._local, 'conn') or self._local.conn is None:
            self._local.conn = None
        return self._local.conn

    def _set_conn(self, conn):
        self._local.conn = conn

    def _is_connection_healthy(self):
        conn = self._get_conn()
        if conn is None:
            return False
        if conn.closed:
            return False
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
            return True
        except Exception:
            return False

    def _reset_connection(self):
        conn = self._get_conn()
        if conn is not None:
            try:
                if not conn.closed:
                    conn.rollback()
                    conn.close()
            except Exception:
                pass
            self._set_conn(None)

    def connect(self):
        if self._is_connection_healthy():
            return self._get_conn()

        self._reset_connection()

        for attempt in range(3):
            try:
                conn = psycopg2.connect(self.dsn)
                conn.autocommit = False
                self._set_conn(conn)
                logger.info(f"Database connection established for thread {threading.current_thread().name}")
                return conn
            except Exception as e:
                logger.error(f"Database connection attempt {attempt + 1} failed: {e}")
                if attempt == 2:
                    raise
                import time
                time.sleep(1)

    @contextmanager
    def get_cursor(self, cursor_factory=RealDictCursor):
        conn = self.connect()
        try:
            with conn.cursor(cursor_factory=cursor_factory) as cur:
                yield cur
            conn.commit()
        except Exception as e:
            logger.error(f"Database error: {e}")
            try:
                conn.rollback()
            except Exception:
                self._reset_connection()
            raise

    def close(self):
        self._reset_connection()

    def create_audio_metadata(self, audio_id: str, filename: str, file_size: int) -> None:
        with self.get_cursor() as cur:
            cur.execute(
                """
                INSERT INTO audio_metadata (audio_id, filename, file_size, status)
                VALUES (%s, %s, %s, 'processing')
                ON CONFLICT (audio_id) DO NOTHING
                """,
                (audio_id, filename, file_size)
            )
        logger.info(f"Created metadata for audio: {audio_id}")

    def insert_fingerprint(self, audio_id: str, fingerprint: List[int], duration: float) -> None:
        with self.get_cursor() as cur:
            cur.execute(
                "SELECT insert_fingerprint(%s, %s, %s)",
                (audio_id, fingerprint, duration)
            )
        logger.info(f"Inserted fingerprint for audio: {audio_id}, length: {len(fingerprint)}")

    def mark_failed(self, audio_id: str, error_message: str) -> None:
        try:
            with self.get_cursor() as cur:
                cur.execute(
                    "SELECT mark_audio_failed(%s, %s)",
                    (audio_id, error_message)
                )
            logger.error(f"Marked audio as failed: {audio_id}, error: {error_message}")
        except Exception as e:
            logger.error(f"Failed to mark audio as failed in DB: {e}")

    def get_fingerprint(self, audio_id: str) -> Optional[Tuple[str, List[int], int]]:
        with self.get_cursor() as cur:
            cur.execute(
                """
                SELECT audio_id, fingerprint, EXTRACT(EPOCH FROM created_at)::bigint as created_at
                FROM audio_fingerprints
                WHERE audio_id = %s
                """,
                (audio_id,)
            )
            result = cur.fetchone()
            if result:
                return result['audio_id'], result['fingerprint'], result['created_at']
            return None

    def get_audio_status(self, audio_id: str) -> Optional[dict]:
        with self.get_cursor() as cur:
            cur.execute(
                """
                SELECT audio_id, status, error_message,
                       EXTRACT(EPOCH FROM created_at)::bigint as created_at,
                       EXTRACT(EPOCH FROM processed_at)::bigint as processed_at
                FROM audio_metadata
                WHERE audio_id = %s
                """,
                (audio_id,)
            )
            result = cur.fetchone()
            if result:
                return dict(result)
            return None

    def query_similar(self, fingerprint: List[int], threshold: float, limit: int) -> List[dict]:
        with self.get_cursor() as cur:
            cur.execute(
                "SELECT * FROM query_similar_fingerprints(%s, %s, %s)",
                (fingerprint, threshold, limit)
            )
            return [dict(row) for row in cur.fetchall()]

    def query_similar_v2(self, fingerprint: List[int], threshold: float, limit: int) -> List[dict]:
        with self.get_cursor() as cur:
            cur.execute(
                "SELECT * FROM query_similar_fingerprints_v2(%s, %s, %s)",
                (fingerprint, threshold, limit)
            )
            return [dict(row) for row in cur.fetchall()]

    def update_audio_metadata(self, audio_id: str, duration: float,
                              sample_rate: int, channels: int, bit_rate: int) -> None:
        with self.get_cursor() as cur:
            cur.execute(
                """
                UPDATE audio_metadata
                SET duration = %s, sample_rate = %s, channels = %s, bit_rate = %s
                WHERE audio_id = %s
                """,
                (duration, sample_rate, channels, bit_rate, audio_id)
            )
        logger.info(f"Updated metadata for audio: {audio_id}")
