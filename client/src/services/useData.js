import { useEffect, useState } from 'react';
import { api } from './api';

export function useData(url, revision = 0, session = true) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    api(url, { signal: abort.signal, session }).then(
      data => { if (!abort.signal.aborted) setState({ url, revision, data }); },
      error => { if (!abort.signal.aborted) setState({ url, revision, error }); },
    );
    return () => abort.abort();
  }, [url, revision, session]);
  return state.url === url && state.revision === revision ? state : {};
}

export function useDebounced(value) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
