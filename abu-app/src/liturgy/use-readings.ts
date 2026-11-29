/**
 * The readings' references, fetched the first time a service is opened and kept: the Catholic Lectionary's
 * (public/liturgy/readings.json) and the Church of Nigeria's Holy Communion readings (public/liturgy/anglican.json).
 */
import { useQuery } from '@tanstack/react-query';

import { API_URL } from '@/api/config';

import type { AnglicanData } from './anglican-readings';
import type { ReadingsData } from './readings';

function useJson<T>(file: string, enabled: boolean) {
  return useQuery({
    queryKey: ['liturgy', file],
    queryFn: async (): Promise<T> => {
      const res = await fetch(`${API_URL}/liturgy/${file}`);
      if (!res.ok) throw new Error('The readings couldn’t be loaded.');
      return (await res.json()) as T;
    },
    enabled,
    // They only change with a new version of the app.
    staleTime: 864e5,
  });
}

export const useReadingsData = (enabled = true) => useJson<ReadingsData>('readings.json', enabled);
export const useAnglicanData = (enabled = true) => useJson<AnglicanData>('anglican.json', enabled);
