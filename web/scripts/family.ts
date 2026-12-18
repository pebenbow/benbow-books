/**
 * Manage who may sign in and claim books.
 *
 *   npm run family                              # list
 *   npm run family -- add "Jane Doe" jane@example.com
 *   npm run family -- remove jane@example.com   # existing claims are kept
 */
import { adminClient, run } from "./admin-client";

const USAGE = 'Usage: npm run family [-- add "Name" email | remove email]';

run(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const db = adminClient();

  if (!cmd || cmd === "list") {
    const { data, error } = await db.from("family_members").select("name, email, created_at").order("name");
    if (error) throw new Error(error.message);
    if (!data.length) console.log("The family list is empty.");
    else console.table(data.map((m) => ({ name: m.name, email: m.email, added: m.created_at.slice(0, 10) })));
    return;
  }

  if (cmd === "add") {
    const [name, rawEmail] = rest;
    const email = rawEmail?.trim().toLowerCase();
    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(USAGE);
    const { error } = await db.from("family_members").upsert({ name: name.trim(), email });
    if (error) throw new Error(error.message);
    console.log(`Added ${name} <${email}>. They can now claim books on the site with this email.`);
    return;
  }

  if (cmd === "remove") {
    const email = rest[0]?.trim().toLowerCase();
    if (!email) throw new Error(USAGE);
    const { data, error } = await db.from("family_members").delete().eq("email", email).select("name");
    if (error) throw new Error(error.message);
    console.log(data.length ? `Removed ${data[0].name} <${email}>.` : `${email} was not on the list.`);
    return;
  }

  throw new Error(USAGE);
});
