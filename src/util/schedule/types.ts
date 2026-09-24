export type GroupedWeekday = {
  date: string;
  entries: Array<GroupedAnimeEntryGroup | GroupedMiscEntryGroup>;
};

export type GroupedAnimeEntryGroup = {
  type: 'anime';
  date: string;
  time: string;
  entries: Array<{
    scheduleEntryId: number;
    animeId: number | null;
    sequence: number | null;
    titleEnglish: string | null;
    titleNative: string | null;
    titleRomaji: string | null;
    episodes: number[];
    platformIds: number[];
    note: string | null;
    shortTitle: string | null;
    logoUrl: string | null;
  }>;
};

export type GroupedMiscEntryGroup = {
  type: 'misc';
  date: string;
  time: string;
  entries: Array<{
    title: string | null;
    description: string | null;
    platformIds: number[];
  }>;
};

export type GroupedScheduleWeek = GroupedWeekday[];

export type Schedule = {
  scheduleInfo: {
    scheduleId: number;
    year: number;
    week: number;
    note: string | null;
  },
  scheduleEntries: ScheduleEntry[];
}

export type ScheduleEntry = {
  scheduleEntry: {
    date: string;
    time: string | null;
    type: "anime" | "misc" | "hololive" | "game" | "event" | "sponsored";
    scheduleEntryId: number;
    note: string | null;
    platformId: number,
  };
  anime?: {
    animeId: number;
    sequence: number;
    titleEnglish: string;
    titleNative: string;
    titleRomaji: string;
    episodes: number[];
    shortTitle: string | null;
    logoUrl: string | null;
    watchedAfter?: Date;
  } | null;
  misc?: {
    title: string;
    description: string | null;
  } | null;
};
