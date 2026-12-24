import { randomUUID } from "node:crypto";
import type { Item } from "@cascade/shared/api";

export const item = (over: Partial<Item> = {}): Item => ({
  id: randomUUID(),
  source_id: null,
  kind: "wiki",
  title: "Blood Falls",
  label: "Wikipedia",
  author: null,
  class: null,
  blurb: "",
  minutes: 6,
  url: "https://example.com/",
  credit: "",
  art: "wiki/abc",
  published_at: null,
  state: "table",
  kept: false,
  place: 0,
  dealt: 1,
  at: "2026-12-01T00:00:00.000Z",
  finished_at: null,
  ...over,
});
