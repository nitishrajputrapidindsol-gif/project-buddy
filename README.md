# Project Buddy

A simple project and task tracker that runs in the browser.

- Create projects with a description, deadline and colour
- Add tasks with a due date and priority (low / medium / high)
- Move tasks through **To do → In progress → Done**; overdue tasks are flagged
- See each project's progress, filter by status, and search tasks
- Works on desktop and phone (responsive layout, installable as a web app)

Data is saved in your browser (`localStorage`). Sign in to sync it across devices through
[Supabase](https://supabase.com); without sign-in it stays on the device you use.

## Sync setup (Supabase)

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project: **SQL Editor → New query**, paste [`supabase/schema.sql`](supabase/schema.sql), and **Run**.
   This creates one private row of data per user, protected by Row Level Security.
3. **Authentication → URL Configuration**: set **Site URL** to where the app runs
   (e.g. `http://localhost:5173`) and add the same address under **Redirect URLs**.
4. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key into
   [`config.js`](config.js). Never use the `service_role` / secret key.

Then use **Email me a sign-in link** in the sidebar. How sync works: each project carries an
`updatedAt` time and the newest copy wins; deleted projects are remembered so they don't come back.
Changes made offline are pushed when you're back online, and open devices update live.

## Run it locally

No install or build step is needed. From this folder:

```bash
python3 -m http.server 5173
```

Then open <http://localhost:5173>.

## Files

- `index.html` — page layout and dialogs
- `styles.css` — styling, light/dark mode, mobile layout
- `app.js` — projects, tasks, filters, saving, and the account panel
- `sync.js` — Supabase sign-in, merging and live sync
- `config.js` — your Supabase URL and anon key (empty = sync off)
- `supabase/schema.sql` — database table and access rules
- `manifest.json`, `icon.svg` — lets phones install it like an app
