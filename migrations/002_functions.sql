CREATE OR REPLACE FUNCTION hamming_distance(arr1 INTEGER[], arr2 INTEGER[])
RETURNS INTEGER AS $$
DECLARE
    distance INTEGER := 0;
    len INTEGER;
    i INTEGER;
BEGIN
    len := LEAST(array_length(arr1, 1), array_length(arr2, 1));
    FOR i IN 1..len LOOP
        IF arr1[i] != arr2[i] THEN
            distance := distance + 1;
        END IF;
    END LOOP;
    distance := distance + ABS(array_length(arr1, 1) - array_length(arr2, 1));
    RETURN distance;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION fingerprint_similarity(arr1 INTEGER[], arr2 INTEGER[])
RETURNS DOUBLE PRECISION AS $$
DECLARE
    distance INTEGER;
    max_len INTEGER;
BEGIN
    distance := hamming_distance(arr1, arr2);
    max_len := GREATEST(array_length(arr1, 1), array_length(arr2, 1));
    IF max_len = 0 THEN
        RETURN 0.0;
    END IF;
    RETURN 1.0 - (distance::DOUBLE PRECISION / max_len::DOUBLE PRECISION);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION query_similar_fingerprints(
    query_fp INTEGER[],
    threshold DOUBLE PRECISION DEFAULT 0.7,
    result_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    audio_id UUID,
    filename VARCHAR,
    similarity DOUBLE PRECISION,
    match_count INTEGER,
    created_at TIMESTAMPTZ
) AS $$
DECLARE
    query_len INTEGER;
    query_subfp INTEGER[];
    new_query_id UUID;
BEGIN
    query_len := array_length(query_fp, 1);
    
    query_subfp := ARRAY(
        SELECT DISTINCT unnest(query_fp)
    );
    
    INSERT INTO similarity_queries (query_fingerprint, threshold)
    VALUES (query_fp, threshold)
    RETURNING query_id INTO new_query_id;

    RETURN QUERY
    WITH candidate_matches AS (
        SELECT 
            sf.audio_id,
            COUNT(*) as match_count
        FROM fingerprint_subfingerprints sf
        WHERE sf.subfingerprint = ANY(query_subfp)
        GROUP BY sf.audio_id
        HAVING COUNT(*) >= (query_len * 0.1)::INTEGER
        ORDER BY match_count DESC
        LIMIT result_limit * 10
    )
    SELECT 
        cm.audio_id,
        am.filename,
        fingerprint_similarity(query_fp, af.fingerprint) as similarity,
        cm.match_count,
        am.created_at
    FROM candidate_matches cm
    JOIN audio_fingerprints af ON cm.audio_id = af.audio_id
    JOIN audio_metadata am ON cm.audio_id = am.audio_id
    WHERE fingerprint_similarity(query_fp, af.fingerprint) >= threshold
    ORDER BY similarity DESC
    LIMIT result_limit;

    UPDATE similarity_queries
    SET total_matches = (
        SELECT COUNT(*) 
        FROM similarity_results 
        WHERE query_id = new_query_id
    )
    WHERE query_id = new_query_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION insert_fingerprint(
    p_audio_id UUID,
    p_fingerprint INTEGER[],
    p_duration DOUBLE PRECISION
)
RETURNS VOID AS $$
DECLARE
    i INTEGER;
    fp_len INTEGER;
BEGIN
    INSERT INTO audio_fingerprints (audio_id, fingerprint, duration)
    VALUES (p_audio_id, p_fingerprint, p_duration);

    fp_len := array_length(p_fingerprint, 1);
    
    FOR i IN 1..fp_len LOOP
        INSERT INTO fingerprint_subfingerprints (audio_id, subfingerprint, position)
        VALUES (p_audio_id, p_fingerprint[i], i);
    END LOOP;

    UPDATE audio_metadata
    SET status = 'completed',
        processed_at = NOW()
    WHERE audio_id = p_audio_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION mark_audio_failed(
    p_audio_id UUID,
    p_error_message TEXT
)
RETURNS VOID AS $$
BEGIN
    UPDATE audio_metadata
    SET status = 'failed',
        error_message = p_error_message,
        processed_at = NOW()
    WHERE audio_id = p_audio_id;
END;
$$ LANGUAGE plpgsql;
