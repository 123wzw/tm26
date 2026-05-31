CREATE OR REPLACE FUNCTION find_matching_segments(
    query_fp INTEGER[],
    target_fp INTEGER[],
    min_segment_length INTEGER DEFAULT 8,
    max_offset INTEGER DEFAULT 20
)
RETURNS TABLE (
    query_start INTEGER,
    query_end INTEGER,
    target_start INTEGER,
    target_end INTEGER,
    similarity DOUBLE PRECISION
) AS $$
DECLARE
    query_len INTEGER;
    target_len INTEGER;
    min_len INTEGER;
    max_len INTEGER;
    i INTEGER;
    j INTEGER;
    offset_val INTEGER;
    current_match INTEGER;
    best_match INTEGER;
    best_offset INTEGER;
    seg_q_start INTEGER;
    seg_q_end INTEGER;
    seg_t_start INTEGER;
    seg_t_end INTEGER;
    seg_sim DOUBLE PRECISION;
    match_map BOOLEAN[];
BEGIN
    query_len := array_length(query_fp, 1);
    target_len := array_length(target_fp, 1);
    min_len := LEAST(query_len, target_len);
    max_len := GREATEST(query_len, target_len);

    IF min_len < min_segment_length THEN
        RETURN;
    END IF;

    match_map := ARRAY_FILL(false, ARRAY[query_len]);

    <<outer_loop>>
    FOR i IN 1..query_len LOOP
        IF match_map[i] THEN
            CONTINUE outer_loop;
        END IF;

        best_match := 0;
        best_offset := 0;

        FOR offset_val IN -max_offset..max_offset LOOP
            current_match := 0;
            FOR j IN 0..min_segment_length - 1 LOOP
                IF i + j > query_len OR i + j + offset_val < 1 OR i + j + offset_val > target_len THEN
                    EXIT;
                END IF;
                IF query_fp[i + j] = target_fp[i + j + offset_val] THEN
                    current_match := current_match + 1;
                END IF;
            END LOOP;

            IF current_match > best_match THEN
                best_match := current_match;
                best_offset := offset_val;
            END IF;
        END LOOP;

        IF best_match >= min_segment_length * 0.6 THEN
            seg_q_start := i;
            seg_q_end := i;
            seg_t_start := i + best_offset;
            seg_t_end := i + best_offset;

            WHILE seg_q_end < query_len AND seg_t_end < target_len LOOP
                IF query_fp[seg_q_end + 1] = target_fp[seg_t_end + 1] THEN
                    seg_q_end := seg_q_end + 1;
                    seg_t_end := seg_t_end + 1;
                ELSE
                    EXIT;
                END IF;
            END LOOP;

            WHILE seg_q_start > 1 AND seg_t_start > 1 LOOP
                IF query_fp[seg_q_start - 1] = target_fp[seg_t_start - 1] THEN
                    seg_q_start := seg_q_start - 1;
                    seg_t_start := seg_t_start - 1;
                ELSE
                    EXIT;
                END IF;
            END LOOP;

            IF seg_q_end - seg_q_start + 1 >= min_segment_length THEN
                seg_sim := 0.0;
                FOR j IN seg_q_start..seg_q_end LOOP
                    IF j - seg_q_start + seg_t_start <= target_len THEN
                        IF query_fp[j] = target_fp[j - seg_q_start + seg_t_start] THEN
                            seg_sim := seg_sim + 1.0;
                        END IF;
                    END IF;
                END LOOP;
                seg_sim := seg_sim / (seg_q_end - seg_q_start + 1);

                IF seg_sim >= 0.5 THEN
                    query_start := seg_q_start;
                    query_end := seg_q_end;
                    target_start := seg_t_start;
                    target_end := seg_t_end;
                    similarity := seg_sim;
                    RETURN NEXT;

                    FOR j IN seg_q_start..seg_q_end LOOP
                        IF j <= query_len THEN
                            match_map[j] := true;
                        END IF;
                    END LOOP;
                END IF;
            END IF;
        END IF;
    END LOOP;

    RETURN;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION query_similar_fingerprints_v2(
    query_fp INTEGER[],
    threshold DOUBLE PRECISION DEFAULT 0.7,
    result_limit INTEGER DEFAULT 5
)
RETURNS TABLE (
    audio_id UUID,
    filename VARCHAR,
    similarity DOUBLE PRECISION,
    match_count INTEGER,
    created_at TIMESTAMPTZ,
    target_duration DOUBLE PRECISION,
    target_fingerprint INTEGER[]
) AS $$
DECLARE
    query_len INTEGER;
    query_subfp INTEGER[];
    new_query_id UUID;
    query_duration DOUBLE PRECISION;
BEGIN
    query_len := array_length(query_fp, 1);
    query_duration := query_len * 0.125;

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
        HAVING COUNT(*) >= (query_len * 0.05)::INTEGER
        ORDER BY match_count DESC
        LIMIT result_limit * 20
    )
    SELECT 
        cm.audio_id,
        am.filename,
        fingerprint_similarity(query_fp, af.fingerprint) as similarity,
        cm.match_count,
        am.created_at,
        af.duration as target_duration,
        af.fingerprint as target_fingerprint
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
