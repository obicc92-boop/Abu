/** The Lectionary's references (public/liturgy/readings.json), fetched the first time a Mass is opened and kept. */
import { useQuery } from '@tanstack/react-query';

import { API_URL } from '@/api/config';

import type { ReadingsData } from './readings';

export function useReadingsData() {
  return useQuery({
    queryKey: ['liturgy-readings'],
    queryFn: async (): Promise<ReadingsData> => {
      const res = await fetch(`${API_URL}/liturgy/readings.json`);
      if (!res.ok) throw new Error('The readings couldn’t be loaded.');
      return (await res.json()) as ReadingsData;
    },
    // It only changes with a new version of the app.
    staleTime: 864e5,
  });
}
