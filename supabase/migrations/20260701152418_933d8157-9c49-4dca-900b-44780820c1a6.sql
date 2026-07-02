
CREATE TABLE public.exam_analyses (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  document_ids UUID[] NOT NULL DEFAULT '{}',
  analysis JSONB NOT NULL DEFAULT '{}'::jsonb,
  predicted_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_analyses TO authenticated;
GRANT ALL ON public.exam_analyses TO service_role;
ALTER TABLE public.exam_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own exam analyses" ON public.exam_analyses
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER update_exam_analyses_updated_at BEFORE UPDATE ON public.exam_analyses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.knowledge_graphs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  document_ids UUID[] NOT NULL DEFAULT '{}',
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  edges JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.knowledge_graphs TO authenticated;
GRANT ALL ON public.knowledge_graphs TO service_role;
ALTER TABLE public.knowledge_graphs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own knowledge graphs" ON public.knowledge_graphs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER update_knowledge_graphs_updated_at BEFORE UPDATE ON public.knowledge_graphs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
