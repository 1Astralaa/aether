import { useSyncExternalStore } from 'react';

const query = window.matchMedia('(prefers-color-scheme: dark)');

const listen = (changed: () => void) => {
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** Whether Windows is set to dark, kept up to date. */
export const useWindowsIsDark = () => useSyncExternalStore(listen, () => query.matches);
