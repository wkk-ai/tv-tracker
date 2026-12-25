import { Tv, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function Loading() {
  return (
    <p className="loading" role="status">
      Loading…
    </p>
  );
}

export function Problem({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="empty" role="alert">
      <p>{error.message}</p>
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

type ArtworkProps = { src: string | null; large?: string | null; kind: "poster" | "still"; eager?: boolean };

/** Artwork with a quiet stand-in when TVmaze has none or it fails to load. */
export function Artwork({ src, large, kind, eager }: ArtworkProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const [width, height] = kind === "poster" ? [210, 295] : [250, 140];
  return (
    <span className={`artwork ${kind}`}>
      {src && failed !== src ? (
        <img
          src={src}
          srcSet={large ? `${src} 210w, ${large} 680w` : undefined}
          sizes={large ? "(max-width: 700px) 104px, 240px" : undefined}
          alt=""
          width={width}
          height={height}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(src)}
        />
      ) : (
        <Tv size={kind === "poster" ? 32 : 20} aria-hidden="true" />
      )}
    </span>
  );
}

export function Progress({ watched, total, rewatch }: { watched: number; total: number; rewatch?: boolean }) {
  return (
    <span className="progress" aria-hidden="true">
      <span className={rewatch ? "rewatch" : ""} style={{ transform: `scaleX(${total ? watched / total : 0})` }} />
    </span>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // A layout effect closes the dialog while it is still on the page, which gives the focus back to the button.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button tip-left" aria-label="Close" data-tip="Close" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
