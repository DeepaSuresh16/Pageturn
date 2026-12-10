import React, { lazy, Suspense } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import toast from 'react-hot-toast';
import { Brand, Empty } from './components/ui';
import { Auth, Details, Home, Library } from './pages/public';
import { Personal } from './pages/personal';
import { AdminBookForm, AdminBooks, AdminCategories, AdminDashboard, AdminLayout, AdminSettings, AdminUsers } from './pages/admin';
import { query } from './services/api';
import { useSession } from './services/session';

const Reader = lazy(() => import('./pages/reader'));

function Layout() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header"><div className="shell nav-inner">
      <Brand />
      <nav aria-label="Main navigation">
        <NavLink end to="/">Home</NavLink><NavLink to="/library">Library</NavLink>
        {user ? <><NavLink to="/dashboard">Dashboard</NavLink><NavLink to="/my-books">My books</NavLink>
          {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}</> : <Link to="/#about">About</Link>}
      </nav>
      <div className="nav-actions">{user ? <button className="button small" onClick={async () => {
        try { await logout(); navigate('/'); } catch (error) { toast.error(error.message); }
      }}>Sign out</button> : <><Link className="button small quiet" to="/login">Sign in</Link>
        <Link className="button primary small" to="/register">Get started</Link></>}</div>
    </div></header>
    <Outlet />
    <footer className="site-footer"><div className="shell"><Brand /><p>A digital library for curious readers.</p><Link to="/library">Explore the library</Link></div></footer>
    <Toaster position="top-right" />
  </>;
}

export function Protected({ admin = false }) {
  const { user, error, load } = useSession();
  const location = useLocation();
  if (user === undefined) return <main className="shell page" role="status">Checking your session…</main>;
  if (error) return <main className="shell page"><p className="notice error" role="alert">{error}</p><button className="button" onClick={load}>Try again</button></main>;
  if (!user) return <Navigate replace to={'/login' + query({ next: location.pathname })} />;
  if (admin && user.role !== 'admin') return <Navigate replace to="/dashboard" />;
  return <Outlet />;
}

function Scroll() {
  const { pathname, hash } = useLocation();
  React.useEffect(() => {
    if (hash === '#about') document.getElementById('about')?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return <><Scroll /><Routes><Route element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="library" element={<Library />} />
    <Route path="books/:id" element={<Details />} />
    <Route path="login" element={<Auth />} />
    <Route path="register" element={<Auth register />} />
    <Route element={<Protected />}>
      <Route path="dashboard" element={<Personal dashboard />} />
      <Route path="my-books" element={<Personal />} />
      <Route path="read/:id" element={<Suspense fallback={<main className="shell page" role="status">Opening reader…</main>}><Reader /></Suspense>} />
    </Route>
    <Route element={<Protected admin />}><Route path="admin" element={<AdminLayout />}>
      <Route index element={<AdminDashboard />} /><Route path="books" element={<AdminBooks />} />
      <Route path="books/new" element={<AdminBookForm />} /><Route path="books/:id/edit" element={<AdminBookForm />} />
      <Route path="users" element={<AdminUsers />} /><Route path="categories" element={<AdminCategories />} />
      <Route path="statistics" element={<AdminDashboard reading />} /><Route path="settings" element={<AdminSettings />} />
    </Route></Route>
    <Route path="*" element={<main className="shell page"><Empty>Page not found.</Empty><Link className="button" to="/">Return home</Link></main>} />
  </Route></Routes></>;
}
