/** On or off: a scrap of paper that slides across. */
export function Switch({
  on,
  label,
  flip,
  disabled,
}: {
  on: boolean;
  label: string;
  flip: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={flip}
      disabled={disabled}
    >
      <span>
        <i />
      </span>
    </button>
  );
}
