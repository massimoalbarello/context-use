import { PUBLICATION_VISIBILITIES } from '@context-use/context-use/client';

export function publicationVisibilityFromSearch(value: unknown) {
  const visibility = PUBLICATION_VISIBILITIES.find((option) => option === value);
  return visibility === 'all' ? undefined : visibility;
}
