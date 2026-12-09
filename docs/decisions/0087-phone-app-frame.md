# 0087: On a phone, nothing that opens changes the layout underneath (owner, 9 Dec)

Status: accepted, 9 Dec 2026. Owner: "Make Neighbourhood Watch work like a proper app on my iPhone ... decide anything
I haven't specified yourself, and record those decisions in an ADR." Amends `docs/design/phone-layout.md` (O55).

## Context

The owner uses Codehouse through Neighbourhood Watch in Safari on an iPhone. Two faults: the session view zoomed in,
and a menu or panel that opened squashed the rest of the screen instead of sitting on top of it. Each cause the owner
named was checked in the browser (Edge, phone emulation, against main's code at 1cc216e7) before it was fixed:

| Cause | What the browser showed |
|---|---|
| A fixed sheet inside `.pane` (`container-type: inline-size`) is pinned to the pane | **Confirmed.** The Changes sheet's bottom was at 888 px on an 844 px screen; with the pane's `container-type` set to `normal` it was at 844. Size containment makes the pane the containing block of its fixed descendants. |
| A file opened on a phone splits the session | **Confirmed in effect.** With a side panel open the pane stayed one column, but the transcript was hidden (`display: none`) and the viewer took its place; with none open the desktop's two-column rule applied. Either way the layout under it changed. |
| The 16 px rule for boxes is weak (`:where()`) | **Not seen failing** in the demo: every box drawn was 16 px. It was still too weak to rely on (any Tailwind size beats it), so it is now firm. |
| Fixed-width pop-ups overflow | **Not seen overflowing** at 360 px (the + menu ran from 19 to 319 px). They are sheets on a phone now, so their widths no longer matter there. |
| Safari ignores `interactive-widget=resizes-content` | Known Safari behaviour; answered by the frame below. |

## Decision

All of it applies only under the phone layout (`:root[data-layout="phone"]`, `PHONE_QUERY`); a computer's window is
drawn as before, which `phone-layout.test.tsx` and `phone-browser.test.ts` check.

1. **One sheet, in the top layer.** `components/PhoneSheet.tsx` is a `<dialog>` opened with `showModal()`. The top
   layer is placed against the screen whatever the dialog's ancestors are (a container query, a backdrop filter, a
   transform), which is why it is used rather than another `position: fixed` box. The browser draws the backdrop and
   makes the rest of the page inert, which is the focus trap; a tap on the backdrop, Esc and a swipe down on the grab
   handle close it. Three kinds: `sheet` (up from the foot, as tall as it needs, at most the frame less the safe area),
   `full` (the whole frame) and `action` (a menu's choices as one wide row each, with Cancel). Chosen over the Popover
   API because a modal dialog gives inertness and the backdrop for free, and is supported in Safari since 15.4.
2. **What goes through it on a phone:** Panels and every side panel (Changes, Terminal, Details and the rest); the file
   viewer, as a `full` sheet; every `Menu.tsx` menu, as an action sheet; the + menu (action sheet); Ctrl+R prompt
   search (a sheet, which putting the keyboard away does not close); the pull request list (a button that opens a
   sheet, where a computer has a drop-down); and the kill switch's confirmation.
3. **The pane never splits.** On a phone the pane gets no `data-viewer` or `data-rail`, so none of the desktop's split
   rules can apply, and `phone.css` keeps `.pane-body` at one column with `!important` against any of them. A side
   panel inside its sheet is drawn whole, whatever the pane's container query would hide.
4. **A fixed app frame.** `html`, `body` and `#root` are pinned (`position: fixed`, `overflow: hidden`); only the
   transcript and lists scroll, and `overscroll-behavior: none` everywhere stops the bounce. `lib/phone.ts`
   `startPhoneFrame` sizes the frame from `visualViewport` (`--frame-h`, `--frame-top`, `--frame-bottom`), so with the
   keyboard up the prompt box sits just above it and a sheet sits above it too. A keyboard is taken to be up when the
   visual viewport is more than 80 px shorter than the window (smaller changes are Safari's toolbars settling). With
   the keyboard down the frame's top is 0 whatever `offsetTop` says (iOS 26 is reported to leave it above 0), the page
   is scrolled back to the top, and the frame is measured again 350 ms after a box loses focus, when the keyboard has
   gone. It starts and stops with the phone layout itself (`usePhoneMark`), so `App.tsx` did not change.
5. **Zoom.** Every text box, select, `contenteditable` and the composer is at least 16 px, set in the utilities layer
   with `!important`, as the 44 px rule for targets is, so nothing smaller can win. `touch-action: manipulation` on the
   page and every control stops double-tap zoom and the tap delay. Pinch-zoom stays: no `user-scalable=no` and no
   `maximum-scale` (accessibility).
6. **Menus position from the visual viewport.** On a computer it is the window, so nothing changes there.
7. **CNW's own pages.** The same viewport (`viewport-fit=cover, interactive-widget=resizes-content`, still zoomable),
   16 px boxes on a phone (`max-width: 759px` or a coarse pointer, matching CNW's own rail breakpoint), and
   `touch-action`. The tab bar keeps its four columns: on a phone it shows **Board, Inbox, Sessions and More**, and More
   lists Usage, Activity, Server and You. These are the three a phone is used for most (what waits, the computers and
   their sessions); the rest is settings and history. From 760 px the rail shows all seven as before, and More is
   hidden.

## Consequences

- A phone user can no longer see a panel and the transcript at once. That is the point: a phone's screen is one thing
  at a time, and closing the sheet gives the transcript back unchanged.
- Any new thing that opens must use `PhoneSheet` on a phone. `phone-browser.test.ts` fails any open sheet that is not
  in the top layer, any visible box under 16 px and anything wider than the screen, on every phone screen it checks.

## Tests

- `apps/web/test/phone-browser.test.ts`, in Edge without a window at 360, 390 and 430 px wide, portrait and landscape,
  light, dark and forced colours: for Panels, a side panel, a file in the viewer, the session's menu, the + menu, prompt
  search and the kill switch's confirmation, opening it leaves the transcript the same size, the sheet is in the top
  layer and placed against the screen, nothing is wider than the screen, and no visible box is under 16 px.
- `apps/web/test/phone-layout.test.tsx`: Panels, a side panel and a menu open with `showModal()` and the pane keeps no
  split; a file opens in a full-screen sheet and the pane gets no viewer column; at a computer's width a menu is a
  floating list, the side panel a column, and nothing opens a dialog.
- `apps/cnw/test/page.test.ts`: the phone tab bar is Board, Inbox, Sessions and More; More lists the rest; the viewport,
  16 px boxes and `touch-action` are set.
- Break checks (9 Dec):
  - opening the sheet in place (`setAttribute("open")` rather than `showModal()`) fails the browser tests for Panels,
    light and dark, and the jsdom test;
  - the viewer given its second column back (in the pane, with `data-viewer`, and phone.css's one-column rule removed)
    fails the jsdom viewer test. In the browser that break made the viewer test crawl through its six sizes, each step
    waiting out its time limits, so it was stopped after 10 minutes rather than left to fail.
