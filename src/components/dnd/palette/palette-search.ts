import type { Section } from '~/types';

// The sections whose name contains `query`, ignoring case and the spaces
// around it, in their palette order. An empty query keeps every section. The
// built-in palette shows this; `useDndPalette().sections` stays the full list.
export const filterPaletteSections = (
  sections: Section[],
  query: string,
): Section[] => {
  const needle = query.trim().toLocaleLowerCase();

  if (needle === '') {
    return sections;
  }

  return sections.filter(section =>
    section.name.toLocaleLowerCase().includes(needle),
  );
};
