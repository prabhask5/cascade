// Saved: what is for later, what was kept, and everything that was finished.
import type { Item } from "@cascade/shared/api";
import { useMemo, useRef } from "react";
import type { Shelf } from "@/lib/client/app";
import { open, useApp, useStore, useView } from "@/lib/client/go";
import type { Laid } from "@/lib/client/masonry";
import { Block } from "./browse";
import { Boat, Chips, Icon, Round } from "./paper";
import { Table } from "./table";

const when = (i: Item) => i.finished_at ?? i.at;
const SHELVES: Record<Shelf, { of: (i: Item) => boolean; title: string; text: string }> = {
  later: {
    of: (i) => i.state === "later",
    title: "Nothing is waiting",
    text: "Hold a card in Browse and keep it for later: it waits here, on this phone, for as long as you like.",
  },
  kept: {
    of: (i) => i.kept,
    title: "Nothing is kept yet",
    text: "Keep a story while you read it, and it stays here, also when you are done with it.",
  },
  finished: {
    of: (i) => i.state === "finished",
    title: "Nothing is finished yet",
    text: "What you are done with lives here and nowhere else.",
  },
};

export function Saved() {
  const app = useApp();
  const scroller = useRef<HTMLDivElement>(null);
  const shelf = useView((v) => v.shelf);
  const items = useStore((s) => s.items);
  const loaded = useStore((s) => s.loaded);
  const counts = useMemo(() => {
    const n = { later: 0, kept: 0, finished: 0 };
    for (const i of items.values())
      for (const s of ["later", "kept", "finished"] as const) if (SHELVES[s].of(i)) n[s]++;
    return n;
  }, [items]);
  const cards = useMemo<Laid[]>(
    () =>
      [...items.values()]
        .filter(SHELVES[shelf].of)
        .sort((a, b) => when(b).localeCompare(when(a)))
        .map((item) => ({ key: item.id, item })),
    [items, shelf],
  );
  return (
    <div className="page" ref={scroller}>
      <header className="head">
        <h1>Saved</h1>
        <div className="head-buttons">
          <Round label="Search" bg="var(--sheet)" onClick={() => open(app, "search")}>
            <Icon name="search" />
          </Round>
        </div>
      </header>
      <div className="stick">
        <Chips<Shelf>
          label="Which"
          items={[
            ["later", `Later ${counts.later}`],
            ["kept", `Kept ${counts.kept}`],
            ["finished", `Finished ${counts.finished}`],
          ]}
          on={shelf}
          pick={(id) => app.view.set({ shelf: id })}
        />
      </div>
      <div className="under">
        <div className="under-table">
          <Table key={shelf} cards={cards} scroller={scroller} done={false} />
          {loaded && !cards.length && (
            <Block colour="peri" title={SHELVES[shelf].title} text={SHELVES[shelf].text}>
              <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
            </Block>
          )}
          <p className="hint">
            Finished things live here and nowhere else. They never come back to Browse.
          </p>
        </div>
      </div>
    </div>
  );
}
