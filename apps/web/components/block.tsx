// A piece of paper that says that there is nothing, and what can be done.
import type { Filter } from "@/lib/client/app";
import { useApp } from "@/lib/client/go";
import { Boat, Water } from "./paper";

export function Nothing({ signal, filter }: { signal: boolean; filter: Filter }) {
  const app = useApp();
  return (
    <Block
      colour="peri"
      title="You have seen it all"
      text={
        signal
          ? "New things are cut every hour."
          : `Nothing ${filter === "all" ? "" : "of this kind "}is left on this device. More comes when there is signal.`
      }
      {...(signal && { act: "Fetch more now" })}
      onAct={() => void app.deal({ count: 20 })}
    >
      <Boat scale={1.1} style={{ position: "absolute", left: "calc(50% + 35px)", top: 18 }} />
    </Block>
  );
}

/** A piece of paper that says what is wrong, or missing, and what can be done. */
export function Block({
  colour,
  title,
  text,
  act,
  onAct,
  children,
}: {
  colour: string;
  title: string;
  text: string;
  act?: string;
  onAct?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      className="block"
      style={{ background: `color-mix(in srgb, var(--${colour}) 40%, var(--ground))` }}
    >
      {children}
      <BlockWater colour={colour} />
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        {act && (
          <button type="button" className="act" onClick={onAct}>
            {act}
          </button>
        )}
      </div>
    </section>
  );
}
const BlockWater = ({ colour }: { colour: string }) => (
  <Water
    period={195}
    amplitude={8}
    height={60}
    width={900}
    seconds={9}
    top={58}
    fill={`var(--${colour})`}
    style={{ clipPath: "inset(0 0 26px 0)" }}
  />
);
