import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Download, Maximize, Minus, Plus } from 'lucide-react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import toast from 'react-hot-toast';
import { Load } from '../components/ui';
import { api } from '../services/api';
import { useData } from '../services/useData';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
const pdfOptions = { isEvalSupported: false };

function PdfView({ book, initial }) {
  const [page, setPage] = useState(initial?.currentPage || 1);
  const [pageText, setPageText] = useState(String(initial?.currentPage || 1));
  const [total, setTotal] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(720);
  const [completed, setCompleted] = useState(initial?.status === 'completed');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [retry, setRetry] = useState(0);
  const reader = useRef(null);
  const viewport = useRef(null);
  const pending = useRef(null);
  const sequence = useRef(Promise.resolve());
  const endpoint = '/reading/progress/' + book._id;
  const draft = book.status === 'draft';

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.min(840, entry.contentRect.width - 34))));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const persist = (silent = false) => {
      const body = pending.current;
      if (!body) return sequence.current;
      pending.current = null;
      const save = () => api(endpoint, { method: 'PUT', body, keepalive: silent }).then(
        () => { if (!silent) setStatus('Position saved'); },
        error => { if (!silent) setStatus(error.message); },
      );
      sequence.current = sequence.current.then(save);
      return sequence.current;
    };
    const leave = () => { persist(true); };
    const visibility = () => { if (document.visibilityState === 'hidden') leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      leave();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [endpoint]);

  useEffect(() => {
    if (!total || draft || pdfError) return;
    pending.current = { currentPage: page, bookVersion: book.fileVersion };
    const timeout = setTimeout(() => {
      const body = pending.current;
      if (!body) return;
      pending.current = null;
      sequence.current = sequence.current.then(() => api(endpoint, { method: 'PUT', body })).then(
        () => setStatus('Position saved'), error => setStatus(error.message),
      );
    }, 550);
    return () => clearTimeout(timeout);
  }, [book.fileVersion, draft, endpoint, page, pdfError, total]);

  const file = useMemo(() => ({ url: '/api/books/' + book._id + '/read?v=' + book.fileVersion + '&retry=' + retry, withCredentials: true }),
    [book._id, book.fileVersion, retry]);
  const move = next => {
    if (Number.isInteger(next) && next >= 1 && next <= total) {
      setPage(next);
      setPageText(String(next));
      setStatus('');
    } else {
      setPageText(String(page));
      setStatus('Choose a page from 1 to ' + total + '.');
    }
  };
  async function complete() {
    setSaving(true);
    pending.current = null;
    try {
      await sequence.current;
      await api(endpoint + '/complete', { method: 'PUT', body: { currentPage: page, bookVersion: book.fileVersion } });
      setCompleted(true);
      toast.success('Marked as completed.');
    } catch (error) { toast.error(error.message); }
    finally { setSaving(false); }
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await reader.current.requestFullscreen();
    } catch { toast.error('Full-screen mode is unavailable.'); }
  }
  const error = () => setPdfError('This PDF could not be opened. It may be missing, replaced, or damaged.');
  return <section className="reader" ref={reader}>
    <div className="reader-tools">
      <div className="reader-pages">
        <button className="icon-button" aria-label="Previous page" disabled={page <= 1 || !total} onClick={() => move(page - 1)}><ChevronLeft /></button>
        <form onSubmit={event => { event.preventDefault(); move(Number(pageText)); }}>
          <input type="number" min="1" max={total || 1} aria-label="Page number" value={pageText} onChange={event => setPageText(event.target.value)} disabled={!total} />
          <span> / {total || '–'}</span>
        </form>
        <button className="icon-button" aria-label="Next page" disabled={!total || page >= total} onClick={() => move(page + 1)}><ChevronRight /></button>
      </div>
      <div className="reader-pages">
        <button className="icon-button" aria-label="Zoom out" disabled={zoom <= 0.75 || !total} onClick={() => setZoom(value => value - 0.25)}><Minus /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="icon-button" aria-label="Zoom in" disabled={zoom >= 2 || !total} onClick={() => setZoom(value => value + 0.25)}><Plus /></button>
        {document.fullscreenEnabled && <button className="icon-button" aria-label="Toggle full screen" onClick={fullscreen}><Maximize /></button>}
        {book.allowDownload && <a className="icon-button" aria-label="Download PDF" href={'/api/books/' + book._id + '/download'}><Download /></a>}
      </div>
      {!draft && <button className={'button small ' + (completed ? '' : 'primary')} disabled={!total || !!pdfError || saving || completed} onClick={complete}>
        <Check size={17} /> {completed ? 'Completed' : 'Mark as completed'}
      </button>}
    </div>
    {initial?.positionAdjusted && <p className="notice">This PDF was replaced. Your saved position was moved to the last available page.</p>}
    <div className="reader-status"><span>Position {total ? Math.round(100 * page / total) + '%' : '–'}</span>
      <progress aria-label="Reading position" max={total || 1} value={total ? page : 0} /><span role="status">{status}</span></div>
    <div className="reader-viewport" ref={viewport}>
      {pdfError ? <div className="notice error" role="alert">{pdfError} <button className="button small" onClick={() => window.location.reload()}>Reopen book</button>
        <button className="button small" onClick={() => { setTotal(0); setPdfError(''); setRetry(value => value + 1); }}>Retry PDF</button></div>
        : <Document file={file} options={pdfOptions} loading={<p role="status">Opening PDF…</p>}
          onLoadSuccess={pdf => {
            setTotal(pdf.numPages);
            if (page > pdf.numPages) { setPage(pdf.numPages); setPageText(String(pdf.numPages)); }
          }} onLoadError={error}>
          {total > 0 && <Page pageNumber={Math.min(page, total)} width={width} scale={zoom} renderAnnotationLayer={false} onRenderError={error} />}
        </Document>}
    </div>
  </section>;
}

export default function Reader() {
  const { id } = useParams();
  const book = useData('/books/' + id);
  const progress = useData(book.data?.status === 'published' ? '/reading/progress/' + id : null);
  return <main id="main" className="shell page reader-page">
    <Link className="text-link" to={'/books/' + id}>← Book details</Link>
    <Load state={book}>{data => <>
      <h1>{data.title}</h1>
      {data.status === 'draft' ? <PdfView book={data} /> :
        <Load state={progress}>{record => <PdfView key={id + ':' + data.fileVersion} book={data} initial={record} />}</Load>}
    </>}</Load>
  </main>;
}
