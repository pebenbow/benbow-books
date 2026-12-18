"use client";

import { useState } from "react";
import { ClaimError, useFamily } from "./family-provider";

/** Claim / release control on a book page. The rules are enforced in SQL (claim_book / release_book). */
export function ClaimButton({ bookId }: { bookId: number }) {
  const { member, statusOf, identify, claim, release } = useFamily();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = statusOf(bookId);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ClaimError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "unknown") return null;

  const primary = "rounded-md bg-accent px-4 py-2 text-background disabled:opacity-60";
  const secondary = "rounded-md border border-border px-4 py-2 hover:border-gilt disabled:opacity-60";

  let body: React.ReactNode;
  if (status === "claimed") {
    body = <p className="text-muted">Someone in the family has claimed this book.</p>;
  } else if (status === "mine") {
    body = (
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-medium text-accent">You&apos;ve claimed this book.</p>
        <button disabled={busy} onClick={() => void act(() => release(bookId))} className={secondary}>
          {busy ? "Releasing…" : "Release it"}
        </button>
      </div>
    );
  } else if (member) {
    body = (
      <button disabled={busy} onClick={() => void act(() => claim(bookId, member))} className={primary}>
        {busy ? "Claiming…" : "I want this book"}
      </button>
    );
  } else {
    body = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => claim(bookId, await identify(email)));
        }}
        className="space-y-2"
      >
        <label htmlFor="claim-email" className="block text-sm text-muted">
          Family member? Enter the email you gave us to claim this book.
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="claim-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="min-w-0 flex-1 rounded-md border border-border bg-card px-3 py-2 outline-none focus:border-gilt focus:ring-2 focus:ring-gilt/30"
          />
          <button disabled={busy} className={primary}>
            {busy ? "Claiming…" : "I want this book"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-2">
      {body}
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
