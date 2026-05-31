import logging
from concurrent import futures
from typing import List, Tuple

import grpc

from cache import QueryCache, find_matching_segments_py
from config import config
from database import Database
from proto import (
    fingerprint_pb2 as pb2,
    fingerprint_pb2_grpc as pb2_grpc,
)

logger = logging.getLogger(__name__)

FINGERPRINT_PREVIEW_SIZE = 200
TIME_PER_SUBFINGERPRINT = 0.125


class FingerprintService(pb2_grpc.FingerprintServiceServicer):
    def __init__(self, db: Database):
        self.db = db
        self.cache = QueryCache()

    def QuerySimilarAudios(self, request, context):
        fingerprint: List[int] = list(request.fingerprint)
        threshold = request.threshold if request.threshold > 0 else 0.7
        limit = request.limit if request.limit > 0 else 5

        logger.info(
            f"QuerySimilarAudios: fingerprint length={len(fingerprint)}, "
            f"threshold={threshold}, limit={limit}"
        )

        response = pb2.QuerySimilarResponse()
        from_cache = False

        try:
            cached = self.cache.get(fingerprint, threshold, limit)
            if cached is not None:
                response.results.extend([
                    pb2.SimilarAudio(**result) for result in cached
                ])
                response.from_cache = True
                from_cache = True
                logger.info(f"QuerySimilarAudios: cache hit, {len(cached)} results")
                return response

            results = self.db.query_similar_v2(fingerprint, threshold, limit)
            query_duration = len(fingerprint) * TIME_PER_SUBFINGERPRINT
            query_preview = fingerprint[:FINGERPRINT_PREVIEW_SIZE]

            serialized_results = []
            for row in results:
                target_fp = row.get('target_fingerprint', [])
                target_duration = row.get('target_duration', 0.0)
                target_preview = target_fp[:FINGERPRINT_PREVIEW_SIZE] if target_fp else []

                segments = find_matching_segments_py(fingerprint, target_fp)

                similar_audio = pb2.SimilarAudio(
                    audio_id=row['audio_id'],
                    filename=row['filename'],
                    similarity=row['similarity'],
                    created_at=row['created_at'] if row['created_at'] else 0,
                    query_duration=query_duration,
                    target_duration=target_duration,
                    query_fingerprint_preview=[
                        v & 0xFFFFFFFF for v in query_preview
                    ],
                    target_fingerprint_preview=[
                        v & 0xFFFFFFFF for v in target_preview
                    ],
                )

                for seg in segments:
                    similar_audio.segments.append(pb2.MatchSegment(
                        query_start=seg['query_start'],
                        query_end=seg['query_end'],
                        target_start=seg['target_start'],
                        target_end=seg['target_end'],
                        similarity=seg['similarity'],
                    ))

                response.results.append(similar_audio)

                serialized_results.append({
                    'audio_id': row['audio_id'],
                    'filename': row['filename'],
                    'similarity': row['similarity'],
                    'created_at': row['created_at'] if row['created_at'] else 0,
                    'query_duration': query_duration,
                    'target_duration': target_duration,
                    'query_fingerprint_preview': [v & 0xFFFFFFFF for v in query_preview],
                    'target_fingerprint_preview': [v & 0xFFFFFFFF for v in target_preview],
                    'segments': segments,
                })

            response.from_cache = False
            logger.info(f"QuerySimilarAudios: found {len(results)} results")

            self.cache.set(fingerprint, threshold, limit, serialized_results)

            return response

        except Exception as e:
            logger.exception(f"QuerySimilarAudios failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Query failed: {str(e)}")
            return pb2.QuerySimilarResponse()

    def GetAudioFingerprint(self, request, context):
        audio_id = request.audio_id
        logger.info(f"GetAudioFingerprint: audio_id={audio_id}")

        try:
            result = self.db.get_fingerprint(audio_id)
            if result is None:
                context.set_code(grpc.StatusCode.NOT_FOUND)
                context.set_details(f"Audio not found: {audio_id}")
                return pb2.GetFingerprintResponse()

            audio_id, fingerprint, created_at = result

            response = pb2.GetFingerprintResponse(
                audio_id=audio_id,
                fingerprint=fingerprint,
                created_at=created_at if created_at else 0
            )

            logger.info(f"GetAudioFingerprint: returning {len(fingerprint)} subfingerprints")
            return response

        except Exception as e:
            logger.exception(f"GetAudioFingerprint failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Failed to get fingerprint: {str(e)}")
            return pb2.GetFingerprintResponse()

    def GetAudioStatus(self, request, context):
        audio_id = request.audio_id
        logger.info(f"GetAudioStatus: audio_id={audio_id}")

        try:
            result = self.db.get_audio_status(audio_id)
            if result is None:
                context.set_code(grpc.StatusCode.NOT_FOUND)
                context.set_details(f"Audio not found: {audio_id}")
                return pb2.GetStatusResponse()

            response = pb2.GetStatusResponse(
                audio_id=result['audio_id'],
                status=result['status'] or 'unknown',
                error_message=result['error_message'] or '',
                created_at=result['created_at'] if result['created_at'] else 0,
                processed_at=result['processed_at'] if result['processed_at'] else 0
            )

            logger.info(f"GetAudioStatus: status={response.status}")
            return response

        except Exception as e:
            logger.exception(f"GetAudioStatus failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Failed to get status: {str(e)}")
            return pb2.GetStatusResponse()


class GRPCServer:
    def __init__(self, db: Database):
        self.db = db
        self.server = None
        self._port = config.GRPC_PORT
        self._host = config.GRPC_HOST

    def start(self):
        logger.info(f"Starting gRPC server on {self._host}:{self._port}")

        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))

        service = FingerprintService(self.db)
        pb2_grpc.add_FingerprintServiceServicer_to_server(service, self.server)

        listen_addr = f"{self._host}:{self._port}"
        self.server.add_insecure_port(listen_addr)

        self.server.start()
        logger.info(f"gRPC server started on {listen_addr}")

    def wait_for_termination(self):
        if self.server:
            self.server.wait_for_termination()

    def stop(self, grace=5):
        if self.server:
            logger.info(f"Stopping gRPC server with grace period {grace}s")
            self.server.stop(grace)
            logger.info("gRPC server stopped")
