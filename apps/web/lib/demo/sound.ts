// What plays in the demo, which has no sound: a clock that goes on as if there were one. The player asks
// it what it asks a real <audio>.
import { world } from "./world";

export class Sound extends EventTarget {
  preload = "";
  paused = true;
  seeking = false;
  duration = Number.NaN;
  currentTime = 0;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  #src = "";
  #beat: ReturnType<typeof setTimeout> | undefined;
  get src(): string {
    return this.#src;
  }
  set src(to: string) {
    this.pause();
    [this.#src, this.currentTime] = [to, 0];
  }
  removeAttribute(): void {
    this.src = "";
  }
  load(): void {}
  #say = (what: string) => this.dispatchEvent(new Event(what));
  async play(): Promise<void> {
    this.paused = false;
    // From the server it takes a moment until something is heard.
    if (this.#src.startsWith("/")) await new Promise((heard) => setTimeout(heard, 1900));
    if (this.paused) return;
    this.#say("playing");
    this.#go();
  }
  #go(): void {
    clearTimeout(this.#beat);
    this.#beat = setTimeout(() => {
      if (this.paused) return;
      // Underground there is no more of what was not here.
      if (this.#src.startsWith("/") && world.answers === "no") return this.fail();
      this.currentTime += 0.25 * this.playbackRate;
      this.#say("timeupdate");
      this.#go();
    }, 250);
  }
  pause(): void {
    clearTimeout(this.#beat);
    if (this.paused) return;
    this.paused = true;
    this.#say("pause");
  }
  /** Its speaker goes away, or there is no more of it. */
  fail(): void {
    this.paused = true;
    this.#say("error");
  }
}
