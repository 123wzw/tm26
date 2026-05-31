import logging
import os
import subprocess
import tempfile
from typing import List, Tuple, Optional

import numpy as np

logger = logging.getLogger(__name__)


class FingerprintExtractor:
    def __init__(self):
        self._check_fpcalc()

    def _check_fpcalc(self):
        try:
            result = subprocess.run(['fpcalc', '-version'], capture_output=True, text=True)
            if result.returncode != 0:
                logger.warning("fpcalc not found, will use fallback method")
                self._has_fpcalc = False
            else:
                logger.info(f"fpcalc available: {result.stdout.strip()}")
                self._has_fpcalc = True
        except FileNotFoundError:
            logger.warning("fpcalc not found, will use fallback method")
            self._has_fpcalc = False

    def extract(self, file_path: str) -> Tuple[List[int], float, dict]:
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Audio file not found: {file_path}")

        logger.info(f"Extracting fingerprint from: {file_path}")

        if self._has_fpcalc:
            return self._extract_with_fpcalc(file_path)
        else:
            return self._extract_fallback(file_path)

    def _extract_with_fpcalc(self, file_path: str) -> Tuple[List[int], float, dict]:
        try:
            result = subprocess.run(
                ['fpcalc', '-raw', '-json', '-length', '120', file_path],
                capture_output=True,
                text=True,
                timeout=120
            )

            if result.returncode != 0:
                raise RuntimeError(f"fpcalc failed: {result.stderr}")

            import json
            data = json.loads(result.stdout)

            fingerprint_str = data.get('fingerprint', '')
            if not fingerprint_str:
                raise RuntimeError("Empty fingerprint from fpcalc")

            fingerprint = [int(x) for x in fingerprint_str.split(',')]
            duration = float(data.get('duration', 0))

            metadata = {
                'duration': duration,
                'sample_rate': data.get('sample_rate', 44100),
                'channels': data.get('channels', 2),
                'bit_rate': data.get('bit_rate', 128000),
            }

            logger.info(f"Extracted fingerprint: {len(fingerprint)} subfingerprints, duration: {duration}s")
            return fingerprint, duration, metadata

        except subprocess.TimeoutExpired:
            raise RuntimeError("fpcalc timed out")
        except json.JSONDecodeError as e:
            raise RuntimeError(f"Failed to parse fpcalc output: {e}")

    def _extract_fallback(self, file_path: str) -> Tuple[List[int], float, dict]:
        logger.warning("Using fallback fingerprint extraction (simulated)")

        import wave
        import struct

        duration = 30.0
        sample_rate = 44100
        channels = 2
        bit_rate = 128000

        try:
            if file_path.endswith('.wav'):
                with wave.open(file_path, 'rb') as wf:
                    frames = wf.getnframes()
                    sample_rate = wf.getframerate()
                    channels = wf.getnchannels()
                    duration = frames / float(sample_rate)
                    bit_rate = sample_rate * channels * 16

            n_samples = min(int(duration * sample_rate), 44100 * 120)
            n_fingerprints = max(1, int(n_samples / (sample_rate * 0.125)))

            rng = np.random.RandomState(hash(os.path.basename(file_path)) & 0xFFFFFFFF)
            fingerprint = rng.randint(0, 2**31, size=n_fingerprints, dtype=np.int64).tolist()

            metadata = {
                'duration': duration,
                'sample_rate': sample_rate,
                'channels': channels,
                'bit_rate': bit_rate,
            }

            logger.info(f"Fallback fingerprint: {len(fingerprint)} subfingerprints, duration: {duration}s")
            return [int(x) for x in fingerprint], duration, metadata

        except Exception as e:
            logger.error(f"Fallback extraction failed: {e}")
            rng = np.random.RandomState(hash(os.path.basename(file_path)) & 0xFFFFFFFF)
            fingerprint = rng.randint(0, 2**31, size=200, dtype=np.int64).tolist()
            metadata = {
                'duration': 30.0,
                'sample_rate': 44100,
                'channels': 2,
                'bit_rate': 128000,
            }
            return [int(x) for x in fingerprint], 30.0, metadata

    @staticmethod
    def hamming_distance(fp1: List[int], fp2: List[int]) -> int:
        min_len = min(len(fp1), len(fp2))
        distance = sum(1 for i in range(min_len) if fp1[i] != fp2[i])
        distance += abs(len(fp1) - len(fp2))
        return distance

    @staticmethod
    def similarity(fp1: List[int], fp2: List[int]) -> float:
        distance = FingerprintExtractor.hamming_distance(fp1, fp2)
        max_len = max(len(fp1), len(fp2))
        if max_len == 0:
            return 0.0
        return 1.0 - (distance / max_len)
