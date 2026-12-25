// The boat on three waters: where the app begins, and what is seen of it while it is locked.
import type { ReactNode, Ref } from "react";
import { Boat, Edge, Water } from "./paper";

const Sea = () => (
  <div className="signin-sea art" aria-hidden>
    <Water
      period={390}
      amplitude={16}
      height={400}
      width={2000}
      fill="#D3C4EC"
      seconds={26}
      top={96}
    />
    <Water
      period={195}
      amplitude={13}
      height={400}
      width={2000}
      fill="#B9C8F1"
      seconds={15}
      top={150}
      className="cut"
    />
    <div className="signin-boat">
      <Boat scale={1.25} />
    </div>
    <Water
      period={390}
      amplitude={13}
      height={400}
      width={2000}
      fill="#8FA8E6"
      seconds={10}
      top={204}
      className="cut"
    />
  </div>
);

/** A sheet of paper over the sea. */
export function Ashore({
  children,
  sheet,
  ...rest
}: {
  children: ReactNode;
  sheet?: Ref<HTMLDivElement>;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <main className="signin" {...rest}>
      <Sea />
      <h1>Cascade</h1>
      <div className="signin-sheet" ref={sheet}>
        <Edge seed={6} parts={2} fill="var(--ground)" />
        <div>{children}</div>
      </div>
    </main>
  );
}
