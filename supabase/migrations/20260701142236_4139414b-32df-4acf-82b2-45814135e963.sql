UPDATE public.documents d
SET status = 'failed',
    metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('error', 'No chunks found - please reindex')
WHERE status = 'ready'
  AND NOT EXISTS (SELECT 1 FROM public.document_chunks c WHERE c.document_id = d.id);