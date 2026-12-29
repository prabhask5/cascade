"use client";
// A part that breaks takes only its own page with it. The rest of the app goes on.
import { Component, Fragment, type ReactNode, Suspense } from "react";
import { late } from "@/lib/client/again";
import type { Layer } from "@/lib/client/app";

const Broke = late(() => import("./trouble"), "Broke");

export class Keeps extends Component<
  { layer?: Layer; children: ReactNode },
  { broke: boolean; n: number }
> {
  override state = { broke: false, n: 0 };
  static getDerivedStateFromError = () => ({ broke: true });
  override componentDidCatch(error: unknown): void {
    console.error("[app] a page broke", error);
  }
  #again = () => this.setState(({ n }) => ({ broke: false, n: n + 1 }));
  override render() {
    if (!this.state.broke) return <Fragment key={this.state.n}>{this.props.children}</Fragment>;
    return (
      <Suspense>
        <Broke again={this.#again} {...(this.props.layer ? { layer: this.props.layer } : {})} />
      </Suspense>
    );
  }
}
