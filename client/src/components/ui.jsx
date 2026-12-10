import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronLeft, ChevronRight, Library, Search } from 'lucide-react';

export function Brand() {
  return <Link to="/" className="brand"><span className="brand-icon"><BookOpen size={21} /></span>Page<span>Turn</span></Link>;
}

export function SearchBox({ value, onChange, onSubmit, label = 'Search books', placeholder = 'Search by title, author, or ISBN…' }) {
  const contents = <><Search size={19} aria-hidden="true" /><input aria-label={label} placeholder={placeholder}
    maxLength={100} value={value} onChange={event => onChange(event.target.value)} />{onSubmit && <button className="button primary">Search</button>}</>;
  return onSubmit ? <form className="search" onSubmit={event => { event.preventDefault(); onSubmit(); }}>{contents}</form>
    : <div className="search">{contents}</div>;
}

export function Cover({ book, className = '' }) {
  const [broken, setBroken] = useState('');
  return <div className={'cover ' + className}>{broken !== book.coverUrl && book.coverUrl
    ? <img src={book.coverUrl} alt={book.title + ' cover'} loading="lazy" onError={() => setBroken(book.coverUrl)} />
    : <div className="cover-fallback"><BookOpen size={32} /><span>{book.title}</span></div>}</div>;
}

export function BookCard({ book, children }) {
  return <article className="book-card">
    <Link className="book-cover-link" to={'/books/' + book._id} aria-label={'View ' + book.title}><Cover book={book} /></Link>
    <div className="book-meta">
      <span className="tag">{book.categoryId?.name || book.language}</span>
      <h3><Link to={'/books/' + book._id}>{book.title}</Link></h3>
      <p>{book.author}</p>
      {children}
    </div>
  </article>;
}

export function Empty({ children = 'There are no books to display yet.' }) {
  return <div className="empty"><Library size={29} aria-hidden="true" /><p>{children}</p></div>;
}

export function Load({ state, children, cards = false, retry }) {
  if (state.error) return <div role="alert" className="notice error">{state.error.message}{retry &&
    <button className="button small" onClick={retry}>Try again</button>}</div>;
  if (state.data === undefined) return <div role="status" aria-label="Loading" className={cards ? 'book-grid' : ''}>
    {Array.from({ length: cards ? 4 : 1 }, (_, index) => <div className={'skeleton ' + (cards ? 'sk-card' : '')} key={index} />)}
  </div>;
  return children(state.data);
}

export function Grid({ books }) {
  return books.length ? <div className="book-grid">{books.map(book => <BookCard book={book} key={book._id} />)}</div> : <Empty />;
}

export function Pager({ data, onPage }) {
  return data.totalPages > 1 && <nav className="pager" aria-label="Pagination">
    <button className="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft size={17} /> Previous</button>
    <span>{data.page} / {data.totalPages}</span>
    <button className="button" disabled={data.page >= data.totalPages} onClick={() => onPage(data.page + 1)}>Next <ChevronRight size={17} /></button>
  </nav>;
}

export function useConfirm() {
  const dialog = useRef(null);
  const [action, setAction] = useState(null);
  const confirm = (message, run) => {
    setAction({ message, run });
    dialog.current.showModal();
  };
  const element = <dialog ref={dialog} aria-labelledby="confirm-title" className="dialog" onClose={() => setAction(null)}>
    <h2 id="confirm-title">Confirm change</h2><p>{action?.message}</p>
    <div className="actions"><button className="button" autoFocus onClick={() => dialog.current.close()}>Cancel</button>
      <button className="button danger" onClick={() => { const run = action?.run; dialog.current.close(); run?.(); }}>Confirm</button></div>
  </dialog>;
  return [confirm, element];
}
