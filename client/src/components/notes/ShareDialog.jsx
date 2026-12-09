import React, { useEffect, useState } from 'react';

export function shareUrl(token) {
  return `${window.location.origin}/s/${token}`;
}

export function copyUrl(token) {
  return `${window.location.origin}/?lab=notes&copy=${token}`;
}

export function ShareDialog({ open, onClose, shareToken, onCreate, onRevoke, onCreateCopy, onNotify }) {
  const [busy, setBusy] = useState(false);
  const [copyToken, setCopyToken] = useState(null);

  useEffect(() => {
    if (!open) setCopyToken(null);
  }, [open]);

  if (!open) return null;

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      onNotify?.({
        tone: 'red',
        title: 'Errore',
        body: e instanceof Error ? e.message : 'Riprova',
      });
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (val) => {
    try {
      await navigator.clipboard.writeText(val);
      onNotify?.({ tone: 'cyan', title: 'Link copiato', body: val });
    } catch {
      onNotify?.({ tone: 'gold', title: 'Copia manuale', body: 'Seleziona e copia il link dal campo.' });
    }
  };

  return (
    <div className="on-modal-backdrop" onClick={onClose}>
      <div className="on-modal on-modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="on-modal-header">
          <h3>Condividi nota</h3>
          <button type="button" className="on-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="on-modal-desc">
          {shareToken
            ? 'Chiunque abbia il link di modifica può vedere e modificare questa nota.'
            : 'Questa nota è privata sul tuo profilo. Creando un link puoi condividere una copia o modificarla insieme.'}
        </p>

        <div className="on-share-box">
          <div className="on-share-title">Condividi una copia</div>
          <div className="on-share-sub">
            Chi apre questo link riceve una copia indipendente nelle sue note. Le sue modifiche non toccano la tua.
          </div>
          {copyToken ? (
            <div className="on-copy-row">
              <input
                className="on-input"
                readOnly
                value={copyUrl(copyToken)}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="on-btn-outline" onClick={() => copyText(copyUrl(copyToken))}>
                📋
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="on-btn-outline full"
              disabled={busy}
              onClick={() => run(async () => setCopyToken(await onCreateCopy()))}
            >
              📄 Crea link per una copia
            </button>
          )}
        </div>

        <div className="on-share-title" style={{ marginTop: 14 }}>
          Modifica insieme
        </div>
        {shareToken ? (
          <div className="on-stack">
            <div className="on-copy-row">
              <input
                className="on-input"
                readOnly
                value={shareUrl(shareToken)}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="on-btn-outline" onClick={() => copyText(shareUrl(shareToken))}>
                📋
              </button>
            </div>
            <button
              type="button"
              className="on-btn-danger full"
              disabled={busy}
              onClick={() => run(onRevoke)}
            >
              🚫 Disattiva condivisione
            </button>
            <div className="on-share-sub">
              Disattivando, la copia condivisa viene eliminata e il link smette di funzionare. La tua nota resta privata sul tuo profilo.
            </div>
          </div>
        ) : (
          <button type="button" className="on-accent-btn full" disabled={busy} onClick={() => run(onCreate)}>
            🔗 Crea link di condivisione
          </button>
        )}
      </div>
    </div>
  );
}
