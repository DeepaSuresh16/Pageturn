import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { SessionProvider } from '../src/services/session';

const response = (data, status = 200) => new Response(JSON.stringify(status === 200 ?
  { success: true, data } : { success: false, message: String(data) }), { status });
const book = { _id: '0123456789abcdef01234567', title: 'Clever Algorithms', author: 'Example Author',
  categoryId: { name: 'Technology' }, coverUrl: '/api/books/0123456789abcdef01234567/cover' };
let network;

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  network = vi.fn((url) => Promise.resolve(
    url === '/api/auth/me' || url === '/api/auth/refresh' ? response('Sign in to continue.', 401) :
      url === '/api/categories' ? response([]) : response({ results: [], page: 1, totalPages: 0, totalRecords: 0 }),
  ));
  vi.stubGlobal('fetch', network);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function open(path) {
  return render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
}

describe('PageTurn navigation', () => {
  it('redirects an expired or anonymous session away from a reader route', async () => {
    open('/read/' + book._id);
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy();
    expect(network).toHaveBeenCalledWith('/api/auth/refresh', expect.anything());
    expect(network.mock.calls.some(([url]) => url.endsWith('/read'))).toBe(false);
  });

  it('enforces the admin guard before rendering admin data', async () => {
    network.mockImplementation(url => Promise.resolve(url === '/api/auth/me' ? response({ name: 'Reader', role: 'user' }) :
      response({ completed: [], reading: [], favorites: [], recent: [] })));
    open('/admin');
    expect(await screen.findByRole('heading', { name: 'Welcome, Reader' })).toBeTruthy();
    expect(network.mock.calls.some(([url]) => url.startsWith('/api/admin'))).toBe(false);
  });

  it('validates matching passwords before sending a registration request', async () => {
    const user = userEvent.setup();
    open('/register');
    await user.type(screen.getByLabelText('Full name'), 'Reader Example');
    await user.type(screen.getByLabelText('Email address'), 'reader@example.test');
    await user.type(screen.getByLabelText('Password', { exact: true }), 'Long password');
    await user.type(screen.getByLabelText('Confirm password'), 'Wrong password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Passwords must match.');
    expect(network.mock.calls.some(([url]) => url === '/api/auth/register')).toBe(false);
  });

  it('renders a loading state followed by an empty catalogue', async () => {
    open('/library');
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    expect(await screen.findByText('No books match your search.')).toBeTruthy();
  });

  it('debounces catalogue searches and displays server results', async () => {
    const user = userEvent.setup();
    network.mockImplementation(url => Promise.resolve(
      url === '/api/auth/me' || url === '/api/auth/refresh' ? response('Sign in to continue.', 401) :
        url === '/api/categories' ? response([]) :
          response({ results: url.includes('q=Clever') ? [book] : [], totalRecords: url.includes('q=Clever') ? 1 : 0 }),
    ));
    open('/library');
    await user.type(screen.getByRole('textbox', { name: 'Search books' }), 'Clever');
    expect(await screen.findByRole('link', { name: book.title })).toBeTruthy();
    expect(network.mock.calls.filter(([url]) => url.includes('q='))).toHaveLength(1);
  });

  it('renders catalogue errors with a working retry', async () => {
    const user = userEvent.setup();
    network.mockImplementationOnce(url => Promise.resolve(response(
      url.startsWith('/api/books') ? 'Catalogue unavailable' : 'Sign in to continue.',
      url.startsWith('/api/books') ? 500 : 401,
    )));
    open('/library');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Catalogue unavailable/);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No books match your search.')).toBeTruthy();
  });
});
