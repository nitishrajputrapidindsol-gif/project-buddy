# Project Buddy

A simple project and task tracker that runs in the browser.

- Create projects with a description, deadline and colour
- Add tasks with a due date and priority (low / medium / high)
- Move tasks through **To do → In progress → Done**; overdue tasks are flagged
- See each project's progress, filter by status, and search tasks
- Works on desktop and phone (responsive layout, installable as a web app)

Data is saved in your browser (`localStorage`), so it stays on the device you use.

## Run it locally

No install or build step is needed. From this folder:

```bash
python3 -m http.server 5173
```

Then open <http://localhost:5173>.

## Files

- `index.html` — page layout and dialogs
- `styles.css` — styling, light/dark mode, mobile layout
- `app.js` — projects, tasks, filters and saving
- `manifest.json`, `icon.svg` — lets phones install it like an app
