import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Check, Clock3, Heart } from 'lucide-react';
import toast from 'react-hot-toast';
import { BookCard, Empty, Load, useConfirm } from '../components/ui';
import { api } from '../services/api';
import { useData } from '../services/useData';
import { useSession } from '../services/session';

const tabs = { reading: 'Currently reading', favorites: 'Favourites', completed: 'Completed', history: 'History' };
const statistics = [
  ['completed', 'Completed', Check], ['reading', 'Currently reading', BookOpen],
  ['favorites', 'Favourites', Heart], ['recent', 'Recently opened', Clock3],
];

export function Personal({ dashboard = false }) {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = Object.hasOwn(tabs, params.get('tab')) ? params.get('tab') : 'reading';
  const [revision, setRevision] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [confirm, dialog] = useConfirm();
  const state = useData('/users/me/' + (dashboard ? 'dashboard' : 'library'), revision);
  function retry() { setRevision(value => value + 1); }
  async function update(path, method, message) {
    setWaiting(true);
    try {
      await api(path, { method });
      toast.success(message);
      retry();
    } catch (error) { toast.error(error.message); }
    finally { setWaiting(false); }
  }
  function items(records, type) {
    if (!records.length) return <Empty>{type === 'favorites' ? 'Save a book to see it here.' : 'Open a book to start your reading history.'}</Empty>;
    return <div className="book-grid">{records.map(record => {
      const book = type === 'favorites' ? record : record.book;
      return <BookCard key={book._id} book={book}>
        {type === 'favorites'
          ? <button className="button small" disabled={waiting} onClick={() => update('/users/me/favorites/' + book._id, 'DELETE', 'Favourite removed.')}>Remove favourite</button>
          : <>
            <p className="position-label">Page {record.currentPage} of {book.totalPages} {record.status === 'completed' && ' · Completed'}</p>
            <progress max={100} value={record.percentage} aria-label="Reading position" />
            {type === 'history' && <p>Opened {new Date(record.lastReadAt).toLocaleDateString()}</p>}
            <Link className="button small primary" to={'/read/' + book._id}>Continue reading</Link>
            <div className="actions">
              {record.status === 'reading' && <button className="plain" disabled={waiting}
                onClick={() => update('/reading/progress/' + book._id + '/complete', 'PUT', 'Book completed.')}>Mark complete</button>}
              <button className="plain" disabled={waiting} onClick={() => confirm('Reset your saved position and completion status for this book?',
                () => update('/reading/progress/' + book._id, 'DELETE', 'Reading progress reset.'))}>Restart</button>
            </div>
          </>}
      </BookCard>;
    })}</div>;
  }
  return <main id="main" className="shell page">
    <div className="page-heading"><h1>{dashboard ? 'Welcome, ' + user.name : 'My books'}</h1>
      <p>{dashboard ? 'Pick up where you left off in your personal library.' : 'Your favourites, reading position and completed titles.'}</p></div>
    <Load state={state} cards retry={retry}>{data => dashboard ? <>
      <div className="stats-grid">{statistics.map(([key, title, Icon]) => <div className="panel stat" key={key}>
        <span className="category-icon"><Icon size={20} /></span><strong>{data[key].length}</strong><span>{title}</span></div>)}</div>
      <section className="section"><div className="section-title"><h2>Continue reading</h2><Link to="/my-books" className="text-link">My books →</Link></div>{items(data.reading.slice(0, 4), 'reading')}</section>
      <section className="section"><div className="section-title"><h2>Recently opened</h2><Link to="/my-books?tab=history" className="text-link">Reading history →</Link></div>{items(data.recent, 'history')}</section>
    </> : <>
      <nav className="tabs" aria-label="My books collections">{Object.entries(tabs).map(([key, label]) =>
        <button key={key} className={tab === key ? 'active' : ''} aria-pressed={tab === key} onClick={() => setParams({ tab: key })}>{label} <span>{data[key].length}</span></button>)}</nav>
      {items(data[tab], tab)}
    </>}</Load>
    {dialog}
  </main>;
}
