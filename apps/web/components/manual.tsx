import { useRef, useState } from "react";
import { copy, NOT_COPIED } from "@/lib/client/copy";

/** No way in to make the tables: the owner pastes the SQL. */
export function Manual({ sql }: { sql: string }) {
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="sql">
      <p>
        Your Supabase has no way in for Cascade to make its tables by itself. It takes one paste:
      </p>
      <ol>
        <li>Copy the SQL.</li>
        <li>Open the SQL editor of your Supabase, paste it and run it.</li>
        <li>Come back here.</li>
      </ol>
      <textarea
        ref={text}
        readOnly
        value={sql}
        rows={5}
        aria-label="SQL to paste"
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        className="act"
        onClick={() =>
          void copy(sql).then((is) => {
            setCopied(is);
            setRefused(!is);
            if (is) setTimeout(() => setCopied(false), 2500);
            else text.current?.focus();
          })
        }
      >
        {copied ? "Copied" : "Copy the SQL"}
      </button>
      {refused && <p role="status">{NOT_COPIED}</p>}
    </div>
  );
}
