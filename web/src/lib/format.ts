/** Shelf labels in the spreadsheet carry photo references in parentheses; hide them from browsers. */
export function shelfLabel(shelf: string | null): string | null {
  return shelf ? shelf.replace(/\s*\(.*\)\s*$/, "") : null;
}
