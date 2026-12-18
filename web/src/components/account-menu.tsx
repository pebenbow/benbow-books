"use client";

import { useFamily } from "./family-provider";

/** Header note showing who is claiming on this device, with a way to switch. */
export function AccountMenu() {
  const { member, claims, forget } = useFamily();
  if (!member) return null;

  const count = claims?.mine.size ?? 0;
  return (
    <div className="flex items-center gap-3 text-sm text-muted">
      <span>
        Claiming as <span className="text-foreground">{member.name}</span>
        {count > 0 && <> · {count} claimed</>}
      </span>
      <button onClick={forget} className="underline hover:text-accent">
        Not you?
      </button>
    </div>
  );
}
