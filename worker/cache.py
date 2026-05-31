import hashlib
import json
import logging
import threading
from typing import List, Optional, Dict, Any

try:
    import redis
except ImportError:
    redis = None

from config import config

logger = logging.getLogger(__name__)


class QueryCache:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return
        self._initialized = True
        self.redis_client = None
        self.enabled = config.REDIS_ENABLED
        self.ttl = config.REDIS_CACHE_TTL

        if self.enabled and redis is None:
            logger.warning("Redis package not installed, cache disabled")
            self.enabled = False

        if self.enabled:
            self._connect()

    def _connect(self):
        try:
            self.redis_client = redis.Redis(
                host=config.REDIS_HOST,
                port=config.REDIS_PORT,
                db=config.REDIS_DB,
                decode_responses=False,
                socket_connect_timeout=2,
                socket_timeout=2,
                retry_on_timeout=True,
            )
            if self.redis_client.ping():
                logger.info(f"Redis cache connected at {config.REDIS_HOST}:{config.REDIS_PORT}")
            else:
                logger.warning("Redis ping failed, cache disabled")
                self.enabled = False
        except Exception as e:
            logger.error(f"Failed to connect to Redis: {e}, cache disabled")
            self.enabled = False
            self.redis_client = None

    def _ensure_connection(self):
        if not self.enabled:
            return False
        if self.redis_client is None:
            self._connect()
            return self.enabled
        try:
            self.redis_client.ping()
            return True
        except Exception:
            self._connect()
            return self.enabled

    def _make_key(self, fingerprint: List[int], threshold: float, limit: int) -> str:
        fp_hash = hashlib.sha256()
        for val in fingerprint:
            fp_hash.update(val.to_bytes(4, byteorder='big', signed=True))
        fp_hash.update(f"{threshold:.4f}".encode())
        fp_hash.update(f"{limit}".encode())
        return f"fp:query:{fp_hash.hexdigest()}"

    def get(self, fingerprint: List[int], threshold: float, limit: int) -> Optional[Dict[str, Any]]:
        if not self._ensure_connection():
            return None
        try:
            key = self._make_key(fingerprint, threshold, limit)
            cached = self.redis_client.get(key)
            if cached:
                logger.debug("Cache hit for query")
                return json.loads(cached)
            logger.debug("Cache miss for query")
            return None
        except Exception as e:
            logger.warning(f"Cache get failed: {e}")
            return None

    def set(self, fingerprint: List[int], threshold: float, limit: int,
            results: List[Dict[str, Any]]) -> None:
        if not self._ensure_connection():
            return
        try:
            key = self._make_key(fingerprint, threshold, limit)
            cache_data = json.dumps(results)
            self.redis_client.setex(key, self.ttl, cache_data)
            logger.debug(f"Cache set for query, TTL={self.ttl}s")
        except Exception as e:
            logger.warning(f"Cache set failed: {e}")

    def invalidate_pattern(self, pattern: str = "fp:query:*") -> None:
        if not self._ensure_connection():
            return
        try:
            keys = self.redis_client.keys(pattern)
            if keys:
                self.redis_client.delete(*keys)
                logger.info(f"Invalidated {len(keys)} cache keys")
        except Exception as e:
            logger.warning(f"Cache invalidation failed: {e}")

    def close(self):
        if self.redis_client:
            try:
                self.redis_client.close()
            except Exception:
                pass
            self.redis_client = None


def find_matching_segments_py(
    query_fp: List[int],
    target_fp: List[int],
    min_segment_length: int = 16,
    max_offset: int = 30
) -> List[Dict[str, Any]]:
    query_len = len(query_fp)
    target_len = len(target_fp)

    if query_len < min_segment_length or target_len < min_segment_length:
        return []

    segments = []
    query_idx = 0

    while query_idx <= query_len - min_segment_length:
        window_start = query_idx
        window_end = min(query_idx + min_segment_length, query_len)
        query_window = query_fp[window_start:window_end]

        best_offset = 0
        best_match_count = 0

        search_start = max(0, query_idx - max_offset)
        search_end = min(target_len - min_segment_length, query_idx + max_offset)

        for offset in range(search_start, search_end + 1):
            target_window = target_fp[offset:offset + min_segment_length]
            if len(target_window) < min_segment_length:
                continue
            match_count = sum(1 for a, b in zip(query_window, target_window) if a == b)
            if match_count > best_match_count:
                best_match_count = match_count
                best_offset = offset - query_idx

        if best_match_count >= min_segment_length * 0.7:
            seg_q_start = query_idx
            seg_q_end = query_idx + min_segment_length - 1
            seg_t_start = query_idx + best_offset
            seg_t_end = seg_t_start + min_segment_length - 1

            while seg_q_end + 1 < query_len and seg_t_end + 1 < target_len:
                if query_fp[seg_q_end + 1] == target_fp[seg_t_end + 1]:
                    seg_q_end += 1
                    seg_t_end += 1
                else:
                    break

            while seg_q_start > 0 and seg_t_start > 0:
                if query_fp[seg_q_start - 1] == target_fp[seg_t_start - 1]:
                    seg_q_start -= 1
                    seg_t_start -= 1
                else:
                    break

            seg_len = seg_q_end - seg_q_start + 1
            if seg_len >= min_segment_length:
                matches = 0
                for i in range(seg_len):
                    if query_fp[seg_q_start + i] == target_fp[seg_t_start + i]:
                        matches += 1
                seg_similarity = matches / seg_len

                if seg_similarity >= 0.6:
                    segments.append({
                        'query_start': seg_q_start,
                        'query_end': seg_q_end,
                        'target_start': seg_t_start,
                        'target_end': seg_t_end,
                        'similarity': seg_similarity,
                    })
                    query_idx = seg_q_end + 1
                    continue

        query_idx += 1

    return segments
