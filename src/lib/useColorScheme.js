import { useSyncExternalStore } from 'react';
import colorScheme from './colorScheme';

export default function useColorScheme() {
  return useSyncExternalStore(colorScheme.subscribe, colorScheme.get, colorScheme.get);
}
