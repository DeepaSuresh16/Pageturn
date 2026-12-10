import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { BarChart3, BookOpen, Folder, LayoutDashboard, LogOut, Plus, Settings, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { Empty, Load, Pager, SearchBox, useConfirm } from '../components/ui';
import { api, query } from '../services/api';
import { useSession } from '../services/session';
import { useData, useDebounced } from '../services/useData';

const links = [
  ['', 'Dashboard', LayoutDashboard], ['/books', 'Manage books', BookOpen], ['/books/new', 'Add new book', Plus],
  ['/users', 'Manage users', Users], ['/categories', 'Categories', Folder],
  ['/statistics', 'Reading statistics', BarChart3], ['/settings', 'Settings', Settings],
];

export function AdminLayout() {
  const { logout } = useSession();
  const navigate = useNavigate();
  return <div className="shell admin-layout"><aside className="admin-sidebar">
    <p>Administration</p><nav aria-label="Administration">
      {links.map(([path, label, Icon]) => <NavLink key={path} end to={'/admin' + path}><Icon size={18} /> {label}</NavLink>)}
      <button className="plain" onClick={async () => {
        try { await logout(); navigate('/'); } catch (error) { toast.error(error.message); }
      }}><LogOut size={18} /> Sign out</button>
    </nav>
  </aside><main id="main" className="admin-main"><Outlet /></main></div>;
}

const statLabels = [
  ['publishedBooks', 'Published books'], ['registeredUsers', 'Registered users'],
  ['activeUsers', 'Active accounts'], ['categoryCount', 'Categories'], ['completedRecords', 'Completed readings'],
];

export function AdminDashboard({ reading = false }) {
  const state = useData('/admin/' + (reading ? 'statistics' : 'dashboard'));
  return <><header className="page-heading"><h1>{reading ? 'Reading statistics' : 'Admin dashboard'}</h1>
    <p>{reading ? 'Reading activity recorded across the library.' : 'Manage the catalogue and monitor library activity.'}</p></header>
    <Load state={state}>{data => <>
      <div className="stats-grid">{statLabels.map(([key, label]) => <div className="panel stat" key={key}><strong>{data[key]}</strong><span>{label}</span></div>)}</div>
      <div className="admin-panels">
        <section className="panel"><h2>Most-read books</h2><p>Ranked by the number of readers with a saved position.</p>
          {data.mostRead.length ? <ul className="lines">{data.mostRead.map(row => <li key={row._id}><Link to={'/books/' + row._id}>{row.title}</Link><span>{row.readers} {row.readers === 1 ? 'reader' : 'readers'}</span></li>)}</ul> : <Empty>No reading activity yet.</Empty>}</section>
        <section className="panel"><h2>Recent uploads</h2>
          {data.recentUploads.length ? <ul className="lines">{data.recentUploads.map(book => <li key={book._id}><Link to={'/books/' + book._id}>{book.title}</Link><span className="tag">{book.status}</span></li>)}</ul> : <Empty>No books uploaded yet.</Empty>}</section>
      </div>
    </>}</Load></>;
}

function useMutation() {
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const retry = () => setRevision(value => value + 1);
  async function change(path, method, body, message) {
    setBusy(true);
    try {
      await api(path, { method, body });
      toast.success(message);
      retry();
      return true;
    } catch (error) { toast.error(error.message); return false; }
    finally { setBusy(false); }
  }
  return { revision, busy, retry, change };
}

export function AdminBooks() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [confirm, dialog] = useConfirm();
  const q = useDebounced(search);
  const { revision, busy, retry, change } = useMutation();
  const state = useData('/books' + query({ view: 'admin', q, category, status, sort, page }), revision);
  const cats = useData('/categories?view=admin', revision);
  const filter = setter => value => { setter(value); setPage(1); };
  return <><header className="page-heading section-title"><div><h1>Manage books</h1><p>Publish and maintain the digital catalogue.</p></div>
    <Link className="button primary" to="/admin/books/new"><Plus size={18} /> Add book</Link></header>
    <div className="filters compact"><SearchBox value={search} onChange={filter(setSearch)} />
      <select aria-label="Category" value={category} onChange={e => filter(setCategory)(e.target.value)}><option value="">All categories</option>
        {cats.data?.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select>
      <select aria-label="Publication status" value={status} onChange={e => filter(setStatus)(e.target.value)}><option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select>
      <select aria-label="Sort books" value={sort} onChange={e => filter(setSort)(e.target.value)}><option value="recent">Recently added</option><option value="title">Title A–Z</option></select>
    </div>
    <Load state={search === q ? state : {}} retry={retry}>{data => data.results.length ? <>
      <div className="table-wrap"><table><thead><tr><th scope="col">Title</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{data.results.map(book => <tr key={book._id}>
          <td><Link className="text-link" to={'/books/' + book._id}>{book.title}</Link><small>{book.author}</small></td>
          <td>{book.categoryId?.name}</td><td><span className="tag">{book.status}</span></td>
          <td><div className="actions"><Link className="button small" to={'/admin/books/' + book._id + '/edit'}>Edit</Link>
            <button className="button small" disabled={busy} onClick={() => change('/books/' + book._id, 'PUT',
              { status: book.status === 'published' ? 'draft' : 'published' }, 'Publication status updated.')}>
              {book.status === 'published' ? 'Unpublish' : 'Publish'}</button>
            <button className="button small destructive" disabled={busy} onClick={() => confirm('Delete “' + book.title + '” and its associated reading records?',
              async () => { if (await change('/books/' + book._id, 'DELETE', undefined, 'Book deleted.') && data.results.length === 1 && page > 1) setPage(page - 1); })}>Delete</button></div></td>
        </tr>)}</tbody></table></div><Pager data={data} onPage={setPage} /></> : <Empty>No books match these filters.</Empty>}</Load>
    {dialog}</>;
}

function BookForm({ book, categories }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    for (const name of ['pdf', 'cover']) if (!body.get(name)?.size) body.delete(name);
    for (const flag of ['featured', 'allowDownload']) body.set(flag, String(body.has(flag)));
    setError('');
    setBusy(true);
    try {
      await api('/books' + (book ? '/' + book._id : ''), { method: book ? 'PUT' : 'POST', body });
      toast.success(book ? 'Book updated.' : 'Book added.');
      navigate('/admin/books');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <form className="form panel" onSubmit={submit}>
    <div className="form-grid">
      <label>Title<input name="title" defaultValue={book?.title} required maxLength={200} /></label>
      <label>Author<input name="author" defaultValue={book?.author} required maxLength={160} /></label>
      <label>Category<select aria-label="Category" name="categoryId" defaultValue={book?.categoryId?._id || ''} required>
        <option value="" disabled>Select category</option>{categories.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
      <label>Language<input name="language" defaultValue={book?.language || 'English'} required maxLength={60} /></label>
      <label>Publication year<input name="publicationYear" type="number" min="1" max="2100" defaultValue={book?.publicationYear} required /></label>
      <label>ISBN (optional)<input name="isbn" maxLength={20} defaultValue={book?.isbn} /></label>
    </div>
    <label>Description<textarea name="description" rows={5} defaultValue={book?.description} required maxLength={8000} /></label>
    <div className="form-grid"><label>{book ? 'Replace PDF (optional)' : 'PDF file'}<input name="pdf" type="file" accept=".pdf,application/pdf" required={!book} /></label>
      <label>{book ? 'Replace cover (optional)' : 'Cover image'}<input name="cover" type="file" accept=".jpg,.jpeg,.png,.webp" required={!book} /></label></div>
    <label>Publication status<select aria-label="Publication status" name="status" defaultValue={book?.status || 'draft'}><option value="draft">Draft</option><option value="published">Published</option></select></label>
    <div className="actions"><label className="check"><input type="checkbox" name="featured" defaultChecked={book?.featured} /> Feature on home page</label>
      <label className="check"><input type="checkbox" name="allowDownload" defaultChecked={book?.allowDownload} /> Allow PDF download</label></div>
    {error && <div role="alert" className="notice error">{error}</div>}
    <div className="actions"><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save book'}</button><Link className="button" to="/admin/books">Cancel</Link></div>
  </form>;
}

export function AdminBookForm() {
  const { id } = useParams();
  const book = useData(id ? '/books/' + id : null);
  const categories = useData('/categories?view=admin');
  return <><header className="page-heading"><h1>{id ? 'Edit book' : 'Add new book'}</h1><p>PageTurn reads the page count from the uploaded PDF.</p></header>
    <Load state={categories}>{items => !items.length ? <Empty>Create a category before adding books.</Empty> : id
      ? <Load state={book}>{item => <BookForm key={item._id} book={item} categories={items} />}</Load>
      : <BookForm categories={items} />}</Load></>;
}

export function AdminCategories() {
  const [edit, setEdit] = useState(null);
  const [confirm, dialog] = useConfirm();
  const { revision, busy, retry, change } = useMutation();
  const state = useData('/categories?view=admin', revision);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change('/categories' + (edit ? '/' + edit._id : ''), edit ? 'PUT' : 'POST',
      Object.fromEntries(new FormData(form)), 'Category saved.')) {
      form.reset();
      setEdit(null);
    }
  }
  return <><header className="page-heading"><h1>Categories</h1><p>Organise titles by subject and genre.</p></header>
    <form key={edit?._id || 'new'} className="panel form" onSubmit={submit}>
      <h2>{edit ? 'Edit category' : 'New category'}</h2>
      <label>Name<input required name="name" maxLength={60} defaultValue={edit?.name} /></label>
      <label>Description<textarea name="description" maxLength={500} rows={2} defaultValue={edit?.description} /></label>
      <div className="actions"><button className="button primary" disabled={busy}>Save category</button>
        {edit && <button type="button" className="button" onClick={() => setEdit(null)}>Cancel</button>}</div>
    </form>
    <Load state={state} retry={retry}>{items => items.length ? <div className="table-wrap"><table>
      <thead><tr><th scope="col">Name</th><th scope="col">Description</th><th scope="col">Books</th><th scope="col">Actions</th></tr></thead>
      <tbody>{items.map(item => <tr key={item._id}><td>{item.name}</td><td>{item.description || '—'}</td><td>{item.bookCount}</td>
        <td><div className="actions"><button className="button small" onClick={() => setEdit(item)}>Edit</button>
          <button className="button small destructive" disabled={busy || item.bookCount > 0}
            onClick={() => confirm('Delete “' + item.name + '”?', async () => {
              if (await change('/categories/' + item._id, 'DELETE', undefined, 'Category deleted.') && edit?._id === item._id) setEdit(null);
            })}>Delete</button></div></td></tr>)}</tbody></table></div> : <Empty>No categories yet.</Empty>}</Load>
    {dialog}</>;
}

export function AdminUsers() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [confirm, dialog] = useConfirm();
  const { user, load } = useSession();
  const { revision, busy, retry, change } = useMutation();
  const q = useDebounced(search);
  const state = useData('/admin/users' + query({ q, page }), revision);
  const profile = useData(selected ? '/admin/users/' + selected : null, revision);
  return <><header className="page-heading"><h1>Manage users</h1><p>Review accounts, roles and access.</p></header>
    <div className="filters"><SearchBox label="Search users" placeholder="Search by name or email…" value={search} onChange={value => { setSearch(value); setPage(1); }} /></div>
    {selected && <div className="panel profile"><button className="button small" onClick={() => setSelected(null)}>Close user details</button>
      <Load state={profile}>{data => <><h2>{data.name}</h2><p>{data.email}</p><p>Joined {new Date(data.createdAt).toLocaleDateString()}</p>
        <p>{data.lastLoginAt ? 'Last signed in ' + new Date(data.lastLoginAt).toLocaleString() : 'No sign-in recorded'}</p></>}</Load></div>}
    <Load state={search === q ? state : {}} retry={retry}>{data => data.results.length ? <>
      <div className="table-wrap"><table><thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{data.results.map(account => <tr key={account._id}><td><button className="plain" onClick={() => setSelected(account._id)}>{account.name}</button><small>{account.email}</small></td>
          <td>{account.role}</td><td><span className="tag">{account.isActive ? 'Active' : 'Deactivated'}</span></td>
          <td><div className="actions"><button className="button small" disabled={busy || account._id === user._id}
            onClick={() => confirm((account.isActive ? 'Deactivate ' : 'Reactivate ') + account.name + '?',
              () => change('/admin/users/' + account._id + '/status', 'PATCH', { isActive: !account.isActive }, 'Account status updated.'))}>
            {account.isActive ? 'Deactivate' : 'Reactivate'}</button>
            <button className="button small" disabled={busy} onClick={() => confirm('Change ' + account.name + ' to ' + (account.role === 'admin' ? 'reader' : 'administrator') + '?',
              async () => { if (await change('/admin/users/' + account._id + '/role', 'PATCH',
                { role: account.role === 'admin' ? 'user' : 'admin' }, 'Account role updated.') && account._id === user._id) await load(); })}>
              {account.role === 'admin' ? 'Make reader' : 'Make admin'}</button></div></td></tr>)}</tbody>
      </table></div><Pager data={data} onPage={setPage} />
    </> : <Empty>No accounts match your search.</Empty>}</Load>
    {dialog}</>;
}

export function AdminSettings() {
  const { user } = useSession();
  const status = useData('/health', 0, false);
  return <><header className="page-heading"><h1>Settings</h1><p>Review the current administrator account and application status.</p></header>
    <div className="admin-panels"><section className="panel"><h2>Administrator account</h2><p>{user.name}</p><p>{user.email}</p></section>
      <section className="panel"><h2>Application status</h2><Load state={status}>{data => <p>{data.ready ? 'Database connected' : 'Database unavailable'}</p>}</Load>
        <p>Deployment settings are configured on the server.</p></section></div></>;
}
