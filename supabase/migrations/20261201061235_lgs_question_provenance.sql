-- Optional provenance fields for original AI-generated questions.
ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS source_type TEXT,
    ADD COLUMN IF NOT EXISTS reference_source_id TEXT,
    ADD COLUMN IF NOT EXISTS license_status TEXT,
    ADD COLUMN IF NOT EXISTS provider_used TEXT,
    ADD COLUMN IF NOT EXISTS generator_model TEXT,
    ADD COLUMN IF NOT EXISTS verifier_model TEXT,
    ADD COLUMN IF NOT EXISTS verified BOOLEAN;
