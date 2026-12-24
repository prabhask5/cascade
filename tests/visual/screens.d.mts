import type { Page } from "@playwright/test";

export interface Screen {
  name: string;
  width?: number;
  height?: number;
  night?: boolean;
  path?: string;
  ready?: string;
  before?: (page: Page) => Promise<unknown>;
  go?: (page: Page) => Promise<unknown>;
  without?: [number, number, number, number][];
}
export const SCREENS: Screen[];
