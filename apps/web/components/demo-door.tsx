"use client";
// The way into the demo, open to anyone: the app opens on sample things that are in this page
// alone, and the notice at its top leads out again.
import { useState } from "react";
import { enterDemo } from "@/lib/client/demo-switch";
import { Ashore } from "./sea";

export function DemoDoor() {
  const [opening, setOpening] = useState(false);
  return (
    <Ashore>
      <div className="welcome">
        <h2>Try the demo</h2>
        <p>
          Stories, tales and episodes on cut paper, all made up and all in this page. Nothing is
          saved, nothing is sent, and it starts over when you load it again.
        </p>
        <p className="setup-note">
          This Cascade belongs to somebody. What is theirs is behind a passcode, and never in the
          demo. <a href="/">It is mine: open it</a>
        </p>
        <div className="setup-go passcode-go">
          <button
            type="button"
            disabled={opening}
            onClick={() => {
              setOpening(true);
              void enterDemo();
            }}
          >
            {opening ? "Opening the demo" : "Open the demo"}
          </button>
        </div>
      </div>
    </Ashore>
  );
}
