import { useEffect, useId, useRef } from 'react';

export type PdfPreview = { title: string; url: string };

export function PdfPreviewDialog({ preview, onClose }: { preview: PdfPreview; onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const element = dialog.current!;
        const previousFocus = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        };
    }, []);
    return <dialog ref={dialog} className="invoice-dialog pdf-preview-dialog" aria-labelledby={titleId}
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <div className="pdf-preview-header"><h2 id={titleId}>{preview.title}</h2>
            <button type="button" className="secondary" onClick={onClose} aria-label={`Close ${preview.title}`}>×</button></div>
        <iframe title={preview.title} src={preview.url} />
        <div className="dialog-actions">
            <a className="document" target="_blank" rel="noreferrer" href={preview.url}>Open PDF in a new tab ↗</a>
            <button type="button" className="secondary" onClick={onClose}>Close preview</button></div>
    </dialog>;
}
