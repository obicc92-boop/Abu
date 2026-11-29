/**
 * The Church's day for a group's service, whichever church it is: a Catholic choir's Mass (calendar.ts, with the
 * Vigil Mass the evening before) or an Anglican choir's service (anglican.ts, the Church of Nigeria's calendar), as
 * the Plan screen, a service's page and its song order show it. Other kinds of group, and rehearsals and concerts,
 * have none.
 */
import type { EventKind, GroupType } from '@/api/client';

import { anglicanDay, type AnglicanDay } from './anglican';
import { anglicanLine, anglicanNotes, anglicanTags } from './anglican-readings';
import { massOf, type Colour, type LiturgicalDay } from './calendar';
import { dayLine, tagsForDay } from './words';

export interface ChurchDayView {
  /** "First Sunday of Advent", "Fifth Sunday after Trinity". */
  name: string;
  /** For the service's title. */
  title: string;
  /** "Year B · Purple", "Trinity V · Green". */
  line: string;
  colours: Colour[];
  /** "Or: Saint Fabian; Saint Sebastian", "Also: Fathers’ Day", or nothing. */
  notes: string;
  /** The evening before a Sunday or solemnity (a Catholic Vigil Mass). */
  vigil: boolean;
  /** Song tags that suit the day ("Advent"), to suggest songs. */
  tags: string[];
  /** "18:00", the service's time. */
  time: string;
  catholic?: LiturgicalDay;
  anglican?: AnglicanDay;
}

export function churchDayFor(type: GroupType | undefined, kind: EventKind, date: string | Date, time = ''): ChurchDayView | null {
  if (kind !== 'service') return null;
  if (type === 'catholic') {
    const day = massOf(date, time);
    const options = day.options.map((o) => o.title).join('; ');
    return { name: day.name, title: day.title, line: dayLine(day), colours: day.colours, notes: options ? `Or: ${options}` : '', vigil: day.vigil, tags: tagsForDay(day), time, catholic: day };
  }
  if (type === 'anglican') {
    const day = anglicanDay(date);
    return { name: day.name, title: day.title, line: anglicanLine(day), colours: day.colours, notes: anglicanNotes(day), vigil: false, tags: anglicanTags(day), time, anglican: day };
  }
  return null;
}
