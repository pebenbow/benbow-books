/**
 * Import the catalog spreadsheet and shelf photos into Supabase.
 *
 *   npm run import                     # uses ../book_catalog_prototype.xlsx and ../img
 *   npm run import -- --dry-run        # parse and print, no network calls
 *   npm run import -- --xlsx path/to/file.xlsx --img path/to/photos
 *
 * Re-runnable: photos, books and valuations are upserted by ID.
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 */
import { config } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const BUCKET = "shelf-photos";
const SHEET = "Catalog";
// Photos are served as-is (GitHub Pages has no image optimizer), so shrink phone-sized originals.
const MAX_PHOTO_EDGE = 2000;

type Args = { xlsx: string; img: string; dryRun: boolean };

function parseArgs(argv: string[]): Args {
  const args: Args = {
    xlsx: path.resolve("..", "book_catalog_prototype.xlsx"),
    img: path.resolve("..", "img"),
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--xlsx") args.xlsx = path.resolve(argv[++i]);
    else if (a === "--img") args.img = path.resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

/** Unwrap ExcelJS cell values: formula results, rich text, hyperlinks. */
function cellValue(v: ExcelJS.CellValue): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() === "" ? null : v.trim();
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("result" in v) return cellValue(v.result as ExcelJS.CellValue);
    if ("richText" in v) return cellValue(v.richText.map((r) => r.text).join(""));
    if ("text" in v) return cellValue(v.text as string);
    if ("error" in v) return null;
  }
  return null;
}

const str = (v: string | number | null) => (v === null ? null : String(v));
const num = (v: string | number | null) => {
  if (v === null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
const lower = (v: string | number | null) => (v === null ? null : String(v).toLowerCase());

async function readCatalog(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet(SHEET);
  if (!ws) throw new Error(`Sheet "${SHEET}" not found in ${file}`);

  // Map columns by header text so column order can change.
  const col = new Map<string, number>();
  ws.getRow(1).eachCell((cell, n) => {
    const h = str(cellValue(cell.value));
    if (h) col.set(h, n);
  });
  const need = (h: string) => {
    const n = col.get(h);
    if (!n) throw new Error(`Column "${h}" not found. Headers: ${[...col.keys()].join(", ")}`);
    return n;
  };
  const C = {
    id: need("ID"),
    photo: need("Photo"),
    shelf: need("Shelf / Location"),
    title: need("Title"),
    author: need("Author"),
    publisher: need("Publisher"),
    easton: need("Easton Press?"),
    category: need("Category"),
    confidence: need("ID Confidence"),
    condition: need("Condition"),
    baseLow: need("Base Low ($)"),
    baseHigh: need("Base High ($)"),
    mult: need("Cond. Multiplier"),
    estLow: need("Adj. Low ($)"),
    estHigh: need("Adj. High ($)"),
    estMid: need("Adj. Mid ($)"),
    action: need("Suggested Action"),
    notes: need("Notes"),
  };

  const books = [];
  const valuations = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (n: number) => cellValue(row.getCell(n).value);
    const id = num(get(C.id));
    const title = str(get(C.title));
    if (id === null || !title) continue;

    const updated_at = new Date().toISOString();
    books.push({
      id,
      title,
      author: str(get(C.author)),
      publisher: str(get(C.publisher)),
      easton_press: lower(get(C.easton)) ?? "no",
      category: str(get(C.category)),
      shelf: str(get(C.shelf)),
      photo_id: str(get(C.photo)),
      id_confidence: lower(get(C.confidence)),
      condition: str(get(C.condition)),
      updated_at,
    });
    valuations.push({
      book_id: id,
      base_low: num(get(C.baseLow)),
      base_high: num(get(C.baseHigh)),
      condition_multiplier: num(get(C.mult)),
      est_low: num(get(C.estLow)),
      est_high: num(get(C.estHigh)),
      est_mid: num(get(C.estMid)),
      suggested_action: str(get(C.action)),
      notes: str(get(C.notes)),
      updated_at,
    });
  }
  return { books, valuations };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { books, valuations } = await readCatalog(args.xlsx);
  // Only photos that some book points at are uploaded: the bucket is public, so stray photos
  // (superseded shots, HEIC originals' siblings, outtakes) should never leave this machine.
  const referenced = new Set(books.map((b) => b.photo_id).filter((id): id is string => Boolean(id)));
  const allPhotoFiles = (await readdir(args.img)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const photoFiles = allPhotoFiles.filter((f) => referenced.has(path.parse(f).name));
  const photoIds = new Set(photoFiles.map((f) => path.parse(f).name));

  const missing = [...referenced].filter((id) => !photoIds.has(id));
  if (missing.length) {
    throw new Error(`Books reference photos not found in ${args.img}: ${missing.join(", ")}`);
  }
  const dupes = photoFiles.filter((f, i) => photoFiles.findIndex((g) => path.parse(g).name === path.parse(f).name) !== i);
  if (dupes.length) throw new Error(`More than one image file per photo ID: ${dupes.join(", ")}`);

  const unused = allPhotoFiles.length - photoFiles.length;
  console.log(
    `Parsed ${books.length} books and ${photoFiles.length} referenced photos` +
      (unused ? ` (${unused} unreferenced photo file(s) in ${args.img} skipped).` : "."),
  );
  if (args.dryRun) {
    console.table(
      books.slice(0, 10).map((b, i) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        easton: b.easton_press,
        photo: b.photo_id,
        est_mid: valuations[i].est_mid,
        action: valuations[i].suggested_action,
      })),
    );
    console.log("Dry run: nothing written.");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in web/.env.local");
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const photos = [];
  for (const file of photoFiles) {
    const id = path.parse(file).name;
    const { data: body, info } = await sharp(await readFile(path.join(args.img, file)))
      .rotate() // apply EXIF orientation from phone cameras
      .resize({ width: MAX_PHOTO_EDGE, height: MAX_PHOTO_EDGE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const storage_path = `${id}.jpg`;
    photos.push({ id, storage_path, width: info.width, height: info.height });
    const { error } = await supabase.storage.from(BUCKET).upload(storage_path, body, {
      upsert: true,
      contentType: "image/jpeg",
    });
    if (error) throw new Error(`Upload ${file}: ${error.message}`);
  }
  const p = await supabase.from("photos").upsert(photos);
  if (p.error) throw new Error(`photos: ${p.error.message}`);
  console.log(`Uploaded ${photos.length} photos.`);

  const b = await supabase.from("books").upsert(books);
  if (b.error) throw new Error(`books: ${b.error.message}`);
  const v = await supabase.from("book_valuations").upsert(valuations);
  if (v.error) throw new Error(`book_valuations: ${v.error.message}`);
  console.log(`Upserted ${books.length} books and valuations.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
