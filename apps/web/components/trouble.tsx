// Where there is no page: an address of nothing, and a page that broke. Each has a picture, says in a
// line what it is, and has a way out.
import { type ReactNode, useEffect, useState } from "react";
import type { Layer } from "@/lib/client/app";
import { close, useApp } from "@/lib/client/go";
import { Icon } from "./paper";
import { leaveNowhere } from "./shell";
import "./settings/set.css";
import "./trouble.css";

/** One of public/demo/pictures: it is fetched when it is needed, and moves by itself. */
function Picture({ name, label }: { name: "lost" | "broke"; label: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    void fetch(`/demo/pictures/${name}.svg`).then(
      async (r) => r.ok && setSvg(await r.text()),
      () => {},
    );
  }, [name]);
  return (
    <div
      className="trouble-art art"
      role="img"
      aria-label={label}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
const Card = ({
  title,
  about,
  picture,
  children,
}: {
  title: string;
  about: string;
  picture: ReactNode;
  children: ReactNode;
}) => (
  <section className="trouble-card" role="status">
    {picture}
    <div>
      <h1>{title}</h1>
      <p>{about}</p>
      <div className="two">{children}</div>
    </div>
  </section>
);

/** An address that is of nothing. */
export function Lost() {
  const app = useApp();
  return (
    <div className="trouble-page">
      <Card
        title="Nothing washed up here"
        about="This address leads to no page."
        picture={<Picture name="lost" label="A paper boat on a sandbank, beside a white flag" />}
      >
        <button type="button" className="key main" onClick={() => leaveNowhere(app)}>
          To Browse
        </button>
      </Card>
    </div>
  );
}

/** A page that broke. `layer`: it lies over the tabs, and there is a way back from it. */
export const Broke = ({ again, layer }: { again: () => void; layer?: Layer }) => (
  <div className="trouble-page" data-over={layer}>
    {layer && (
      <button type="button" className="trouble-back" aria-label="Back" onClick={close}>
        <Icon name="back" size={24} width={2.1} />
      </button>
    )}
    <Card
      title="Rough water"
      about="This page broke. Your stories are safe."
      picture={<Picture name="broke" label="A paper boat in a storm" />}
    >
      <button type="button" className="key main" onClick={again}>
        Try again
      </button>
      <button type="button" className="key" onClick={() => location.reload()}>
        Reload
      </button>
    </Card>
  </div>
);
