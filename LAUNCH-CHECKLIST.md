# Launch acceptance checklist

Source verified against the supplied approved site and Core. Automated tests are mock API tests rather than live account tests. All rows need actual desktop 1440px, tablet 768px, mobile 390px, and keyboard review in a Netlify deploy preview. Verify that the production domain remains serving the previous release until approved.

| Route | Expected content & interactions | Automated/source check |
|---|---|---|
| / | 14 hero and 13 community photos, welcome video, animated flowers attached to divider, ministries, map, scroll-responsive topbar, CTA and menu | Generated; all 27 photo paths present; title, image, copy and menu changes tested |
| /about/ | Hero, full welcome/values, both portraits and full biographies, mission cards, CTA | Generated; staff body photos retained |
| /ministries/ | Nine original groups plus outreach cards, photo and CTA; six selected on home in original order | Generated; collection mapping verified |
| /resources/ | Original three featured cards and five link groups; external links and optional detail body | Generated; mock new summary/body detail tested |
| /livestreams/ | Featured video plus nine original archive cards; YouTube plays; latest bulletin link when PDF published; all bulletins link | Generated; optional absent data and simulated PDF tested |
| /calendar/ | Eight weekly, three repeating, three special records; dates confirmed by church before launch | Generated; source recurrence unverified |
| /connect/ | Office/worship information, working phone/email, original Netlify POST form (name contact), completion/notification | Form source preserved; real submission pending |
| /faq/ | Eight questions and full answers; new entry appears | Draft exclusion/new published entry tested |
| /donate/ | Breeze giving iframe responsive; do not initiate a real donation during testing | Original iframe preserved; live service pending |
| /privacy-policy/ | Full original legal text, heading and links | Generated; client approval of policy text pending |
| /terms/ | Original full terms, heading and links | Generated; client approval of terms pending |
| /bulletins/ | Dated published PDFs sorted newest first; actual downloads; no fake PDFs | New route generated; simulated PDF tested |
| /404.html and unknown paths | Branded error, rescue navigation, HTTP 404, noindex | Generated and redirect rule checked; live status pending |
| /wpstream/videos/ | 301 redirect to /livestreams/ | Redirect rule generated; live status pending |
| /resources/{slug}/, /livestreams/{slug}/, /bulletins/{slug}/ | Only published records with actual Body generate a detail route; full body rather than duplicate summary | Mock detail tested; direct refresh pending |

### Real publishing test (after import)
- Edit Home page Title, a body field, gallery image/alt, one native menu label. Save published. Check the shared API logs, Netlify build and deployed HTML. Confirm the original layout remains intact; revert test changes.
- Add a published event/resource/video; verify expected group, order and content. Add a draft with unique text, confirm it is absent from anonymous API, page output and sitemap. Publish and verify.
- Add a resource with distinct Summary and Body. Check listing preview and complete detail page; change record slug and add a redirect from old route in content/redirects.json. Build and check old URL returns 301, new canonical and sitemap.
- Verify public API refuses private types without auth; never deploy a privileged token. Use browser developer tools to verify no secrets or admin requests.
- Check mobile overlay fills viewport, Escape and outside-click behavior, desktop Explore hover/focus, keyboard focus/skip links, reduced motion, slider autoplay/pause off-screen, flowers at bottom edge, parallax, no overflow, no white seams. Compare with original site visually; no browser screenshots were available in the conversion environment.
- Check responsive map, donation and YouTube iframes, consent/privacy expectations, actual PDF links, contact form success notification and spam settings. Try no real payment. Verify church-provided schedule/links.
- Check correct canonical, titles/descriptions, social image and current structured data per page; sitemap/robots in production vs preview, no drafts/private details. Confirm Google Search Console and analytics separately, if used.
- Disconnect mock required service or simulate failure on staging; confirm build fails and prior deployment remains online. Optional missing collection does not break unrelated pages. Mock tests already verified both behaviors.
- Run YouTube sync dry-run, apply once; run again and confirm no duplicate video IDs. Ensure title override, bulletin, service date, category, featured flag/status retained. Confirm no upcoming/private videos. A real run needs configured account and API key.
- Validate DNS, TLS and email records separately; request client approval before switching production branch.
