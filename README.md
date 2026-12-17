# Lost-luggage tag maker

A browser app that makes everything for an NFC + QR luggage tag:
- the **finder page** a stranger sees (Text, Call and Email buttons with a pre-written message)
- the **link** for the QR code and NFC sticker, and the QR code itself
- a live **3D preview** with **raised or inset** text and QR code
- **STL files** for the tag (single nozzle or multi-colour) and an optional **TPU strap**
- the **print steps**: the NFC pause and colour-change heights for the chosen style

It runs entirely in the browser. There is no server and no account, and nothing is uploaded.

## Hosting it (free, about 5 minutes)
The built-in finder page needs this folder on a public website. GitHub Pages is free:
1. Create a **public** GitHub repository with a short name, such as `tags`, and upload everything in this folder. The name is part of every QR link, so shorter names make bolder codes: `tags` gives a 29×29 code where `luggage-tags` gives 33×33.
2. In the repository, go to **Settings → Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then save.
3. After a minute the app is live at `https://YOUR-NAME.github.io/tags/`. Open it and the app fills in its own address.

## How the built-in finder link works
The owner's details are packed into the link itself, after the `#`:
`https://you.github.io/tags-/#SAM+RIVERA*14155550123*SAM%40EXAMPLE.COM`
- The part after `#` is never sent to the web server. Only the phone that opens the link reads it.
- Nothing is stored anywhere, so each tag carries its own details, and you can make tags for other people from the same app.
- To change the details later, print a new tag or rewrite the NFC sticker. To be able to change them without that, choose **My own link** instead, and host the downloaded `finder-page.html` wherever you like.

## Tag layout
The tag is **portrait**, so it reads upright as it hangs. From the top: the strap opening (a round hole for a steel cable, or a slot for a strap), **IF FOUND**, the **QR code** with its 4-square blank margin, the **tap symbol** (the NFC sticker sits right under it), **SCAN OR TAP**, the **name**, and optionally the **phone number**. At the default size it's 56 mm wide and about 91 mm tall, or 98 mm with the phone number. Larger QR codes make it a little wider and taller. Lettering never prints thinner than the nozzle can draw; long lines shrink to fit the width, and the app warns if that makes them too thin. A long name wraps onto two lines instead (split at the space that makes them most even) whenever one line would shrink below 4 mm; both lines share one size. A single long word can't be split, so it shrinks.

## Phone number on the tag
Tick **Print the phone number on the tag** (Tag section) for finders who can't or won't scan. It prints large and bold at the bottom of the tag, under the name. The text defaults to the phone number you entered and can be edited (for example "CALL +1 415 555 0123"). It's saved per person and follows the raised/inset and face-up/face-down choices. Anyone who sees the bag can read it.

## Lettering on the back
Tick **Lettering on the back** to cut a few lines into the back of the tag, in case it flips over. By default: "IF FOUND, / PLEASE CALL / the number" (the name stays on the front only); type your own lines to change it, including adding the name. It's cut 0.6 mm deep and mirrored in the file, so it reads the right way round from behind, face up or face down. On a single-colour print it reads by its shadow; on a multi-colour printer it's filled with the ink colour (part of the colour file).

## People and their pages
**Saved people.** The **Person** picker at the top of the Owner section keeps a list of people. Each one has their own details, tag text and link type, saved in your browser as you type. Use **New** to add someone and **Delete** to remove them. Tag design and strap settings are shared. The list lives only in that browser on that device.

**Three kinds of link** (Link section):
| Link type | Where the details live | Changing details later | QR code |
|---|---|---|---|
| **Details in the link** | Inside the tag's link. Nothing on your site. | Reprint the tag or rewrite its NFC sticker | Larger (about 33×33) |
| **Page on my site** | A page file on your site: `…/tags-/p/<name>` | Upload a new page file; the printed tag keeps working | Bolder (about 29×29) |
| **My own link** | Any page you host | Your choice | Depends on the link |

**Publishing a person's page:**
1. Choose **Page on my site** and set a short **page name** (for example `alex`). Keep the name once the tag is printed.
2. Click **Download alex.html**, then **Upload it on GitHub**, drag the file in, and click **Commit changes**. It goes into the repo's `p` folder and is live in about a minute.
3. On the live site, the app shows whether each page is uploaded and whether it matches the details you've entered.
4. To update someone later, change their details and upload the new file the same way. It replaces the old one.

These pages are public to anyone who has the address, and they tell search engines not to list them. To take one down, delete its file from the `p` folder on GitHub.

## Face-down printing (crispest QR)
Choose **Face down** under Print orientation. The tag prints with its front on the build plate, so the QR code and lettering come out dead flat, with the sharp edges of a first layer.
- The exported file is already turned front-down. It's the same tag rotated, not mirrored, so it reads correctly once you turn the print over.
- Lettering and QR are always **inset** in this mode, because nothing can stand proud of the plate.
- **Single nozzle:** start with light filament. The first 0.6 mm has holes where the dark parts go. Change to dark at layer 0.8 mm (0.7 mm on a 0.2 nozzle); it bridges over the holes, so they show dark from the front.
- **Multi-colour:** the dark parts are a flush inlay 0.4 mm thick, so only the first 2 layers (3 on a 0.2 nozzle) need colour swaps.
- The NFC pocket sits mid-thickness, so its pause height is the same as face up: 2.6 mm (2.5 mm on a 0.2 nozzle).
- A **textured** build plate gives a matte, glare-free QR code; a smooth plate gives a glossy one. Keep elephant-foot compensation on (about 0.15 mm).
- Checked by slicing in PrusaSlicer: the first layer's toolpaths, viewed from the front, read correctly and the QR code scans.

## Strap
Choose how the tag attaches in the app's Strap section:
- **Steel cable loop (default):** a bought stainless-steel cable loop with a screw lock, the most secure option. The tag gets a round hole (default 6 mm) beside the QR code. The cable's screw end has to pass through it, so measure the threaded tip you unscrew and add 1 mm. Unscrew the loop, push the end through the hole and round the handle, and screw it shut. A drop of removable thread-locker or a turn of plumber's tape stops it working loose. Search for "stainless steel luggage tag loops screw lock".
- **Print a TPU strap:** see below.
- **Other bought strap:** leather, PU or PVC straps and worm loops. The tag gets a 5 mm wide slot, 2 mm longer than the strap's width.

## TPU strap: making sure it stays on
A 15 × 2 mm TPU band is strong. What decides whether a strap stays on is how its ends are fastened, so there are three choices:

| Fastening | Security | How it goes on |
|---|---|---|
| **Loop** (default) | Most secure: no fastener to fail | Push one end through the tag's slot, pass the far end through it and pull snug. Put the loop round the handle and pass the whole tag through it. It only comes off if someone passes the tag back through on purpose. Length is measured all the way round: 260–360 mm, default 280 mm. The app's fit check shows the largest handle it fits (about 110 mm around at 280 mm; suitcase handles are typically 80–110 mm) and warns if it's too short. |
| **Bolted (M3)** | Secure, needs a tool to undo, adjustable | Overlap the ends and fit an M3 × 10 mm bolt, a washer each side, and a nylon-insert (nyloc) nut, which can't vibrate loose. One hole at one end, 5 adjustment holes 8 mm apart at the other. 2.4 mm thick for more grip round the bolt. |
| **Quick clip** | Least secure | Squeeze the barbed arrow through the window. A hard pull can fold the barbs back through. Fine for light bags; not recommended for checked luggage. |

- Print straps flat in 95A TPU at 100% infill, so every line runs along the strap.
- The loop goes through the tag's slot folded double: two 2 mm layers plus the bend is about 6 mm. So with a loop strap the slot is 7 mm wide (5 mm otherwise), and either way there are 5 mm of solid plastic between the slot and the tag's edge.
- Straps over 220 mm long need a 256 mm bed, or lay them diagonally on a 220 mm one. The default 280 mm loop prints as a flat oval about 141 × 42 mm and opens out into a big loop.

## Colour theme
Pick a theme with the swatches in the app's header: airport yellow (the default), cognac leather, boarding-pass red, sky blue, or black and white. The app remembers your choice, and the TPU strap preview follows it unless you've picked your own strap colour.
- A **downloaded** finder page carries the theme you picked.
- The **hosted** finder page (the one tags link to) uses your site's default theme. To change it, set `TAG_THEME_DEFAULT` in `theme.js`. The theme is deliberately not stored in each tag's link, because that would add squares to the QR code.

## Keeping the QR code printable
Bigger squares print and scan more reliably, so the app keeps the code as small as it can:
- **Compact links.** QR codes pack uppercase letters and digits far more tightly than other text. So the details after the `#` are written that way: the phone number as plain digits, and the name and email in capitals. The finder page restores normal case ("Sam Rivera", "sam@example.com"); a name like "McDonald" that wouldn't survive the round trip is kept exactly as typed. An optimizer then splits the link into the cheapest mix of QR encoding modes. The address itself stays lowercase (`https://…`), because some phone cameras only recognise a QR code as a link when it starts that way.
- **Short address.** Host the app at a short address (for example `yourname.github.io/tags/`). The QR link goes to the app's address, which forwards to the finder page, so `c/` stays out of the code.
- **Quiet zone.** There's always a blank margin of at least 4 squares around the code, clear of the strap slot and the lettering.
- **Scan check.** The app warns when the squares are too fine to scan once printed (under 2 line widths, or under 0.6 mm) and gives the QR size to use. This threshold comes from decoding simulated prints of each code size with each nozzle.
- **Notes cost squares.** The thank-you and fallback notes travel inside the link. Leave them out for the boldest code.
- Error correction is set to the strongest level that doesn't add squares, so a scuffed tag still scans.

## Files
- `index.html`, `app.js`: the maker app
- `geometry.js`: builds watertight tag and strap meshes (2D booleans with Clipper, exact constrained triangulation with cdt2d)
- `link.js`: compact links and QR encoding
- `theme.js`: colour themes, and the finder page's default theme
- `c/index.html`: the finder page
- `lib/`: three.js (preview), opentype.js (lettering), qrcode-generator, Clipper, cdt2d, fflate (zip)
- `fonts/`: Liberation Sans (SIL Open Font License, see `fonts/LICENSE.txt`)

## Print notes
Pick your **nozzle** in the Tag section. The design and the print steps adapt to it:

| | 0.4 mm nozzle | 0.2 mm nozzle |
|---|---|---|
| Layers | 0.2 mm | 0.1 mm (0.2 mm first layer) |
| Slicer | 0.45 mm lines, 3 walls, 5 top layers | 0.22 mm lines, 4 walls, 8 top layers, outer walls about 40 mm/s |
| Raised height | 0.6 mm | 0.4 mm |
| QR squares | snapped to half-line steps of 0.45 mm, at least 2 lines | snapped to half-line steps of 0.22 mm, so smaller codes work |
| Lettering | bold throughout, strokes at least 0.6 mm | regular name font allowed, strokes at least 0.3 mm |
| NFC pause | layer 2.6 mm | layer 2.5 mm |
| Colour change, inset | layer 3.2 mm (dark to light) | layer 3.1 mm |
| Colour change, raised | layer 4.2 mm (light to dark) | layer 4.1 mm |

- Print face up with no supports. PETG or ASA hold up better than PLA in hot cars and on sunny tarmac.
- Uses 25 mm round NTAG215 (or NTAG213) NFC stickers: [search Amazon](https://www.amazon.com/s?k=NTAG215+NFC+stickers+25mm+round). Buy stickers, not "NFC coins" or keyfobs, which are often over 1 mm thick and won't fit the 0.8 mm pocket.
- **Single nozzle, inset:** the inset lettering shows the dark layers underneath, so no painting is needed.
- **Multi-colour:** load the body and colour STLs together as one object with two parts.
- **TPU strap:** 95A TPU, 100% infill, about 25 mm/s. A 0.4 mm nozzle is strongly recommended, because TPU jams easily in a 0.2 mm one. See the strap section above for the three fastenings.
- Text that is too long shrinks to fit, and the app warns when its strokes get thinner than the nozzle prints cleanly.
