import { useEffect, useRef, useState } from 'react';
import { downloadChatAttachment } from '../lib/chatImageAttachment';
import { supabase } from '../lib/supabase';

type Result = { ref: string; userId: string; url: string | null };

export default function ChatAttachmentImage({ attachment, className }: { attachment: string; className: string }) {
  const host = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => sub?.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!host.current || !('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const node = host.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '320px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !userId) return;
    let disposed = false;
    let objectUrl: string | undefined;
    const onResult = (blob: Blob | null) => {
      if (disposed) return;
      objectUrl = blob ? URL.createObjectURL(blob) : undefined;
      setResult({ ref: attachment, userId, url: objectUrl ?? null });
    };
    void downloadChatAttachment(attachment).then(onResult, () => onResult(null));
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment, visible, userId, attempt]);

  const current = result?.ref === attachment && result.userId === userId ? result : null;
  return (
    <div ref={host}>
      {current?.url ? (
        <>
          <button type="button" className="block" aria-label="Öppna bifogad bild" onClick={() => dialog.current?.showModal()}>
            <img src={current.url} alt="Bifogad bild" className={className} />
          </button>
          <dialog ref={dialog} className="max-h-[95dvh] max-w-[95vw] rounded-xl p-3 backdrop:bg-black/60">
            <form method="dialog" className="mb-2 flex justify-end"><button type="submit" autoFocus>Stäng bild</button></form>
            <img src={current.url} alt="Bifogad bild i full storlek" className="max-h-[78dvh] max-w-full object-contain" />
            <a href={current.url} download="chattbild" className="mt-2 inline-block underline">Spara bild</a>
          </dialog>
        </>
      ) : current ? (
        <button type="button" className="px-2 py-1 text-xs underline" onClick={() => { setResult(null); setAttempt((n) => n + 1); }}>
          Bilden kunde inte visas. Försök igen.
        </button>
      ) : (
        <p className="px-2 py-1 text-xs" aria-live="polite">Laddar bild…</p>
      )}
    </div>
  );
}
