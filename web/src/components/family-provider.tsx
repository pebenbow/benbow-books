"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { browserSupabase } from "@/lib/supabase-browser";

/** Claim status for one book, from the current visitor's point of view. */
export type ClaimStatus = "available" | "claimed" | "mine" | "unknown";

export type FamilyMember = { email: string; name: string };

type FamilyContext = {
  /** The family member using this device (remembered after their first claim), or null. */
  member: FamilyMember | null;
  /** Live claim data; null until loaded or if the database is unreachable. */
  claims: { all: Set<number>; mine: Set<number> } | null;
  statusOf: (bookId: number) => ClaimStatus;
  /** Check an email against the family list and remember it on this device. */
  identify: (email: string) => Promise<FamilyMember>;
  forget: () => void;
  claim: (bookId: number, member: FamilyMember) => Promise<void>;
  release: (bookId: number) => Promise<void>;
};

export class ClaimError extends Error {}

const Ctx = createContext<FamilyContext | null>(null);

export function useFamily(): FamilyContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFamily must be used inside <FamilyProvider>");
  return ctx;
}

// The remembered family member lives in localStorage (raw JSON string, parsed below).
const MEMBER_KEY = "benbow-books:family-member";
const memberListeners = new Set<() => void>();
const subscribeMember = (cb: () => void) => {
  memberListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    memberListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const writeMember = (m: FamilyMember | null) => {
  if (m) localStorage.setItem(MEMBER_KEY, JSON.stringify(m));
  else localStorage.removeItem(MEMBER_KEY);
  memberListeners.forEach((cb) => cb());
};
const parseMember = (raw: string | null): FamilyMember | null => {
  try {
    const m = raw ? JSON.parse(raw) : null;
    return m && typeof m.email === "string" && typeof m.name === "string" ? m : null;
  } catch {
    return null;
  }
};

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const rawMember = useSyncExternalStore(
    subscribeMember,
    () => localStorage.getItem(MEMBER_KEY),
    () => null,
  );
  const member = useMemo(() => parseMember(rawMember), [rawMember]);
  const [claims, setClaims] = useState<FamilyContext["claims"]>(null);

  const loadClaims = useCallback(async (email: string | undefined) => {
    const db = browserSupabase();
    const [all, mine] = await Promise.all([
      db.rpc("claimed_book_ids"),
      email ? db.rpc("my_claimed_book_ids", { p_email: email }) : Promise.resolve({ data: [], error: null }),
    ]);
    // If the database is unreachable (e.g. paused), the catalog still works without claim status.
    if (all.error || mine.error) return;
    setClaims({ all: new Set(all.data as number[]), mine: new Set(mine.data as number[]) });
  }, []);

  // Load claims now, whenever the remembered member changes, and when the tab regains focus.
  useEffect(() => {
    const refresh = () => void loadClaims(member?.email);
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadClaims, member?.email]);

  const statusOf = useCallback(
    (bookId: number): ClaimStatus => {
      if (!claims) return "unknown";
      if (claims.mine.has(bookId)) return "mine";
      return claims.all.has(bookId) ? "claimed" : "available";
    },
    [claims],
  );

  const identify = useCallback(async (rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    const { data, error } = await browserSupabase().rpc("family_name", { p_email: email });
    if (error) throw new ClaimError("Couldn't reach the catalog. Please try again.");
    if (!data) throw new ClaimError("That email isn't on the family list. Ask the site owner to add you.");
    const m = { email, name: data as string };
    writeMember(m);
    return m;
  }, []);

  const forget = useCallback(() => writeMember(null), []);

  const claim = useCallback(
    async (bookId: number, who: FamilyMember) => {
      const { data, error } = await browserSupabase().rpc("claim_book", { p_book_id: bookId, p_email: who.email });
      await loadClaims(who.email);
      if (error) throw new ClaimError("Couldn't claim this book. Please try again.");
      if (data === "taken") throw new ClaimError("Someone else just claimed this book.");
      if (data === "not_family") {
        writeMember(null);
        throw new ClaimError("That email isn't on the family list anymore.");
      }
    },
    [loadClaims],
  );

  const release = useCallback(
    async (bookId: number) => {
      if (!member) return;
      const { error } = await browserSupabase().rpc("release_book", { p_book_id: bookId, p_email: member.email });
      await loadClaims(member.email);
      if (error) throw new ClaimError("Couldn't release this book. Please try again.");
    },
    [loadClaims, member],
  );

  const value = useMemo<FamilyContext>(
    () => ({ member, claims, statusOf, identify, forget, claim, release }),
    [member, claims, statusOf, identify, forget, claim, release],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
