import { studioPath } from '@/lib/studio-location';
/** Where a file of the Library (`rel`, its path in the Library) is fetched from Studio. */
export const libraryUrl = (rel: string): string => studioPath(`/api/library/file?path=${encodeURIComponent(rel)}&v=2`);
