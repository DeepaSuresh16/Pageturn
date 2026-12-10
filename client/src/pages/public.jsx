import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Bookmark, Check, Compass, Download, FlaskConical, GraduationCap, Heart, Laptop, Layers, Sparkles, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import { Cover, Empty, Grid, Load, Pager, SearchBox } from '../components/ui';
import { api, query } from '../services/api';
import { useSession } from '../services/session';
import { useData, useDebounced } from '../services/useData';

const categoryIcons = {
  Fiction: BookOpen, Literature: Bookmark, Technology: Laptop, 'Computer Science': Layers,
  'Artificial Intelligence': Sparkles, Business: TrendingUp, Science: FlaskConical, Education: GraduationCap,
};

export function Home() {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const featured = useData('/books?featured=true&pageSize=4', 0, false);
  const recent = useData('/books?pageSize=4', 0, false);
  const categories = useData('/categories', 0, false);
  return <main id="main" className="shell home">
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-art" />
      <div className="hero-content">
        <p className="hero-label"><Sparkles size={15} /> YOUR DIGITAL LIBRARY</p>
        <h1 id="hero-title">Your next chapter<br /> <em>starts here.</em></h1>
        <p>Discover new reads, build your own bookshelf, and pick up exactly where you left off.</p>
        <Link className="button primary hero-button" to="/library">Explore library <ArrowRight size={18} /></Link>
      </div>
    </section>
    <div className="home-search"><SearchBox value={search} onChange={setSearch} onSubmit={() => navigate('/library' + query({ q: search.trim() }))} /></div>
    <section className="section">
      <div className="section-title"><div><h2>Featured reads</h2><p>Selected from the PageTurn shelves.</p></div>
        <Link className="text-link" to="/library?featured=true">See featured books <ArrowRight size={16} /></Link></div>
      <Load state={featured} cards>{data => <Grid books={data.results} />}</Load>
    </section>
    <section className="section categories-section">
      <div className="section-title"><div><h2>Browse by category</h2><p>Find something that speaks to your interests.</p></div></div>
      <Load state={categories}>{items => {
        const popular = items.filter(item => item.bookCount > 0).sort((a, b) => b.bookCount - a.bookCount).slice(0, 6);
        return popular.length > 0 ? <div className="category-grid">{popular.map(item => {
          const Icon = categoryIcons[item.name] || Compass;
          return <Link className="category-card" to={'/library?category=' + item._id} key={item._id}>
            <span className="category-icon"><Icon size={21} /></span><strong>{item.name}</strong>
            <small>{item.bookCount} {item.bookCount === 1 ? 'book' : 'books'}</small>
          </Link>;
        })}</div> : <Empty>Categories appear here as books are published.</Empty>;
      }}</Load>
    </section>
    <section className="section">
      <div className="section-title"><div><h2>Recently added</h2><p>The newest additions to the library.</p></div>
        <Link className="text-link" to="/library">Browse the catalogue <ArrowRight size={16} /></Link></div>
      <Load state={recent} cards>{data => <Grid books={data.results} />}</Load>
    </section>
    <section className="section about" id="about">
      <div><h2>About PageTurn</h2><p>PageTurn is a digital library for curious readers. Browse the catalogue, open books in your browser, and keep a personal record of what you read.</p></div>
      <ul><li><Check size={18} /> Read directly in your browser</li><li><Check size={18} /> Keep your favourite titles together</li><li><Check size={18} /> Resume from your last saved page</li></ul>
    </section>
  </main>;
}

export function Library() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('q') || '';
  const search = useDebounced(raw);
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'recent';
  const page = params.get('page') || '1';
  const featured = params.get('featured') || '';
  const [revision, retry] = useState(0);
  const results = useData('/books' + query({ q: search, category, sort, page, featured }), revision, false);
  const categories = useData('/categories', revision, false);
  function change(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: key === 'q' });
  }
  return <main id="main" className="shell page">
    <div className="page-heading"><h1>{featured === 'true' ? 'Featured reads' : 'Explore the library'}</h1><p>Find your next read by title, author, category or ISBN.</p></div>
    <div className="filters"><SearchBox value={raw} onChange={value => change('q', value)} />
      <select value={category} onChange={event => change('category', event.target.value)} aria-label="Category">
        <option value="">All categories</option>{categories.data?.map(item => <option value={item._id} key={item._id}>{item.name}</option>)}
      </select>
      <select value={sort} onChange={event => change('sort', event.target.value)} aria-label="Sort books">
        <option value="recent">Recently added</option><option value="title">Title A–Z</option>
      </select>
      {featured && <button className="button" onClick={() => change('featured', '')}>Show all books</button>}
    </div>
    {categories.error && <p role="alert" className="notice error">{categories.error.message}</p>}
    <Load state={raw === search ? results : {}} cards retry={() => retry(value => value + 1)}>{data => <>
      <p className="result-count">{data.totalRecords} {data.totalRecords === 1 ? 'book' : 'books'}</p>
      {data.results.length ? <Grid books={data.results} /> : <Empty>No books match your search.</Empty>}
      <Pager data={data} onPage={value => change('page', value)} />
    </>}</Load>
  </main>;
}

export function Details() {
  const { id } = useParams();
  const { user } = useSession();
  const book = useData('/books/' + id, user?.role || 0, false);
  const favorites = useData(user ? '/users/me/favorites' : null);
  const progress = useData(user && book.data?.status === 'published' ? '/reading/progress/' + id : null);
  const [override, setOverride] = useState(null);
  const [pending, setPending] = useState(false);
  const navigate = useNavigate();
  const isFavorite = override?.id === id ? override.value : favorites.data?.some(item => item._id === id);
  async function toggle() {
    if (!user) return navigate('/login' + query({ next: '/books/' + id }));
    setPending(true);
    try {
      await api('/users/me/favorites/' + id, { method: isFavorite ? 'DELETE' : 'PUT' });
      setOverride({ id, value: !isFavorite });
      toast.success(isFavorite ? 'Removed from favourites.' : 'Added to favourites.');
    } catch (error) { toast.error(error.message); }
    finally { setPending(false); }
  }
  return <main id="main" className="shell page"><Link to="/library" className="text-link">← Back to library</Link>
    <Load state={book}>{item => <article className="details">
      <Cover book={item} />
      <div><span className="tag">{item.categoryId?.name}</span><h1>{item.title}</h1><p className="byline">By {item.author}</p>
        <p className="description">{item.description}</p>
        <dl className="facts">{Object.entries({ Language: item.language, Published: item.publicationYear,
          Pages: item.totalPages, ...(item.isbn ? { ISBN: item.isbn } : {}) }).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className="actions">
          <Link className="button primary" to={'/read/' + id}><BookOpen size={18} />{progress.data ? 'Continue reading' : 'Read book'}</Link>
          {item.status === 'published' && <button className="button" onClick={toggle} disabled={pending || Boolean(user && favorites.data === undefined)}
            aria-pressed={!!isFavorite}><Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />{isFavorite ? 'Favourited' : 'Add to favourites'}</button>}
          {user && item.allowDownload && <a className="button" href={'/api/books/' + id + '/download'}><Download size={18} /> Download PDF</a>}
        </div>
        {favorites.error && <p role="alert" className="notice error">{favorites.error.message}</p>}
      </div>
    </article>}</Load>
  </main>;
}

export function Auth({ register = false }) {
  const { login } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setError(''); }, [register]);
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (register && body.password !== body.confirmPassword) return setError('Passwords must match.');
    setError('');
    setBusy(true);
    try {
      if (register) {
        await api('/auth/register', { method: 'POST', body, session: false });
        toast.success('Account created. Sign in to start reading.');
        navigate('/login' + query({ next: params.get('next') }));
      } else {
        await login(body);
        const next = params.get('next');
        navigate(next && /^\/(?:books|read)\/[a-f0-9]{24}$/i.test(next) ? next : '/dashboard', { replace: true });
      }
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <main id="main" className="shell page auth-page"><div className="panel auth-panel">
    <span className="category-icon"><BookOpen size={22} /></span><h1>{register ? 'Create your account' : 'Welcome back'}</h1>
    <p>{register ? 'Start building your PageTurn bookshelf.' : 'Sign in to continue reading.'}</p>
    <form key={String(register)} className="form" onSubmit={submit}>
      {register && <label>Full name<input name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>}
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={register ? 8 : undefined} maxLength={72}
        autoComplete={register ? 'new-password' : 'current-password'} /></label>
      {register && <label>Confirm password<input name="confirmPassword" type="password" minLength={8} maxLength={72} required autoComplete="new-password" /></label>}
      {error && <div role="alert" className="notice error">{error}</div>}
      <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
    </form>
    <p>{register ? 'Already have an account?' : 'New to PageTurn?'}{' '}
      <Link className="text-link" to={(register ? '/login' : '/register') + query({ next: params.get('next') })}>{register ? 'Sign in' : 'Create an account'}</Link></p>
  </div></main>;
}
