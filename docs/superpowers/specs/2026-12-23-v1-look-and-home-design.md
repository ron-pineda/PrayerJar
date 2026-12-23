# V1 look, Home and the private link

Approved by Ron in chat on 2026-12-23, with one addition: "I want this to still feel modern."

## Why
Anyone asking for prayer should feel known and cared for, and over time be led to Christ.
Today someone who posts signed out never hears back.

## Look, for every page
- Modern and calm: one clear task per screen, open space, few boxes, no decoration.
- Atkinson Hyperlegible Next for headings, menus and buttons (made for low vision). Literata only
  for words people pray and for Scripture.
- Existing warm charcoal and parchment colors. Clay and candlelight belong to the jar alone.
- The jar is a smooth, simple vessel. Motion only means something: light arrives, warms, rises.
- Plain words. No scores, no invented numbers.

## Home
- Opens with "What can we pray about with you?" and a place to type. Other choices sit under "More choices".
- One light per real public prayer. Ember: nobody has prayed yet. Gold: prayed for.
- The page is complete before 3D loads: a still picture with the same lights. 3D replaces it when ready,
  and is skipped for data saver or no WebGL. Reduced motion gets a still frame.
- After sharing: "Your prayer is in the jar", their own light, what happens next.
- Prayer text never appears on Home, because Home is in search engines.
- Below: why people here pray (Jesus), with ways to learn more or find a church.

## Private link (signed-out people)
- `/yours/<prayer id>.<signature>`. HMAC with AUTH_SECRET, so no database change. Changing AUTH_SECRET
  breaks old links.
- Whoever holds it can read messages, report one, and delete the prayer. Said plainly beside it.
- Prayers given a link get a version 8 id. That is how we know someone can read a message; older
  signed-out prayers still take none.
- The key never reaches analytics, feedback or other sites (redaction, no-referrer), and the page is noindex.
- Never saved on the device for them: a shared phone could expose them.

## Later releases
Pray and My Prayers (with the invitation to Jesus, names, updates; the hold button is dropped), then
the answered sky, then the remaining pages.
