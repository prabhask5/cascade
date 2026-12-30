// What the sign and the bar have in common.
/** Two arrows that point in: what is open folds into the dot. */
export const FOLD = "M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5";

/** Pressed with the keyboard, and not with a finger: Safari would draw its frame around where that goes on. */
export const byKeys = (detail: number): boolean => detail === 0;
