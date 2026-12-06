import { createContext, useContext } from 'react';

export interface SectionMenuApi {
  open: () => void;
}

export const SectionMenuContext = createContext<SectionMenuApi>({ open: () => undefined });

export function useSectionMenu(): SectionMenuApi {
  return useContext(SectionMenuContext);
}
