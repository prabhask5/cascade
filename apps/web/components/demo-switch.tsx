"use client";
// The demo's switch, open to anyone. On: the app opens on sample things that are in this page
// alone, and the notice at its top switches it off again.
import { useState } from "react";
import { enterDemo } from "@/lib/client/demo-switch";
import { Ashore } from "./sea";
import { Switch } from "./switch";

export function DemoSwitch() {
  const [on, setOn] = useState(false);
  return (
    <Ashore>
      <div className="welcome">
        <h2>Try the demo</h2>
        <p>
          Stories, tales and episodes on cut paper, all made up and all in this page. Nothing is
          saved, nothing is sent, and it starts over when you load it again.
        </p>
        <div className="demo-row">
          <span>
            <strong>Demo mode</strong>
            {on ? "On. It opens." : "Off. Switch it on to look around."}
          </span>
          <Switch
            on={on}
            label="Demo mode"
            flip={() => {
              setOn(true);
              void enterDemo();
            }}
          />
        </div>
        <p className="setup-note">
          This Cascade belongs to somebody. What is theirs is behind a PIN, and never in the demo.{" "}
          <a href="/">It is mine: open it</a>
        </p>
      </div>
    </Ashore>
  );
}
