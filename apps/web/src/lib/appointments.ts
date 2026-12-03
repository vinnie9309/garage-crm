import dayjs, { type Dayjs } from 'dayjs';

/** Monday of the week containing `d` (dayjs weeks start on Sunday). */
export const mondayOf = (d: Dayjs) => d.startOf('day').subtract((d.day() + 6) % 7, 'day');

/** Monday to Saturday of the week starting on `monday`. */
export const workDays = (monday: Dayjs) => Array.from({ length: 6 }, (_, i) => monday.add(i, 'day'));

/** The appointments that start on `day`. */
export const startingOn = <T extends { startsAt: string }>(items: T[], day: Dayjs) => items.filter((a) => dayjs(a.startsAt).isSame(day, 'day'));
