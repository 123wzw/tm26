CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS audio_metadata (
    audio_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filename VARCHAR(255) NOT NULL,
    file_size BIGINT NOT NULL,
    duration DOUBLE PRECISION,
    sample_rate INTEGER,
    channels INTEGER,
    bit_rate INTEGER,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_audio_metadata_status ON audio_metadata(status);
CREATE INDEX IF NOT EXISTS idx_audio_metadata_created_at ON audio_metadata(created_at);

CREATE TABLE IF NOT EXISTS audio_fingerprints (
    audio_id UUID PRIMARY KEY REFERENCES audio_metadata(audio_id) ON DELETE CASCADE,
    fingerprint INTEGER[] NOT NULL,
    duration DOUBLE PRECISION NOT NULL,
    fingerprint_version INTEGER NOT NULL DEFAULT 1,
    algorithm VARCHAR(50) NOT NULL DEFAULT 'chromaprint',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audio_fingerprints_created_at ON audio_fingerprints(created_at);

CREATE TABLE IF NOT EXISTS fingerprint_subfingerprints (
    id BIGSERIAL PRIMARY KEY,
    audio_id UUID NOT NULL REFERENCES audio_metadata(audio_id) ON DELETE CASCADE,
    subfingerprint INTEGER NOT NULL,
    position INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subfingerprint_hash ON fingerprint_subfingerprints(subfingerprint);
CREATE INDEX IF NOT EXISTS idx_subfingerprint_audio_id ON fingerprint_subfingerprints(audio_id);
CREATE INDEX IF NOT EXISTS idx_subfingerprint_composite ON fingerprint_subfingerprints(subfingerprint, audio_id);

CREATE TABLE IF NOT EXISTS similarity_queries (
    query_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_fingerprint INTEGER[] NOT NULL,
    threshold DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    total_matches INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS similarity_results (
    id BIGSERIAL PRIMARY KEY,
    query_id UUID NOT NULL REFERENCES similarity_queries(query_id) ON DELETE CASCADE,
    audio_id UUID NOT NULL REFERENCES audio_metadata(audio_id) ON DELETE CASCADE,
    similarity_score DOUBLE PRECISION NOT NULL,
    match_count INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_similarity_results_query ON similarity_results(query_id);
CREATE INDEX IF NOT EXISTS idx_similarity_results_score ON similarity_results(similarity_score DESC);
