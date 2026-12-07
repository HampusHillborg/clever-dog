-- Compatibility stage: no bucket visibility change for old app versions.
-- Only 2 chat buckets are affected; dog profile and album media are separate.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('chat-images-v2', 'chat-images-v2', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE INDEX IF NOT EXISTS idx_messages_chat_image_ref
  ON public.messages(image_url) WHERE image_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_legacy_chat_image_path
  ON public.messages (split_part(image_url, '/storage/v1/object/public/chat-images/', 2))
  WHERE image_url LIKE 'https://%/storage/v1/object/public/chat-images/%';

-- Keep old object delivery by known public URL during rollout, but remove
-- the separate anonymous object listing permission. New app readers always
-- use the authenticated object endpoint and inherit the actual message RLS.
DROP POLICY IF EXISTS "public read chat-images" ON storage.objects;
CREATE POLICY "chat image readers can read the message" ON storage.objects
FOR SELECT TO authenticated
USING (
  (bucket_id = 'chat-images-v2' AND EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.image_url = 'chat-images-v2:' || storage.objects.name
  )) OR
  (bucket_id = 'chat-images' AND EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.image_url LIKE 'https://%/storage/v1/object/public/chat-images/%'
      AND split_part(m.image_url, '/storage/v1/object/public/chat-images/', 2) = storage.objects.name
  ))
);

CREATE POLICY "authenticated upload own private chat image" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'chat-images-v2'
  AND split_part(name, '/', 1) = (SELECT auth.uid())::text
  AND split_part(name, '/', 2) ~ '^[a-f0-9-]+\.(jpg|png|webp)$'
  AND split_part(name, '/', 3) = ''
  AND length(name) = length(split_part(name, '/', 1)) + length(split_part(name, '/', 2)) + 1
  AND (public.current_customer_id() IS NOT NULL OR public.is_admin_user())
);

-- Defense in depth: validating a new attachment must not grant Storage SELECT
-- to arbitrary uploaders. This trigger is the only definer and only checks
-- existence, in the caller's own directory, of a matching committed object.
CREATE FUNCTION public.guard_chat_image_reference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  object_path text;
BEGIN
  IF uid IS NULL THEN RETURN NEW; END IF; -- service migrations / maintenance
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.image_url IS NOT NULL OR NEW.image_url IS NOT NULL)
      AND (to_jsonb(OLD) - 'is_read' - 'read_at' - 'updated_at')
          IS DISTINCT FROM (to_jsonb(NEW) - 'is_read' - 'read_at' - 'updated_at') THEN
      RAISE EXCEPTION 'Cannot replace or move a chat attachment' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.image_url LIKE 'chat-images-v2:%' THEN
    object_path := substr(NEW.image_url, length('chat-images-v2:') + 1);
    IF split_part(object_path, '/', 1) <> uid::text
      OR NOT EXISTS (SELECT 1 FROM storage.objects o
                     WHERE o.bucket_id = 'chat-images-v2' AND o.name = object_path) THEN
      RAISE EXCEPTION 'Invalid private chat attachment' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_chat_image_reference() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_chat_image_reference
BEFORE INSERT OR UPDATE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.guard_chat_image_reference();
