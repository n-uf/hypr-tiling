---
title: "What is a tiling window manager? Tiling vs floating"
description: "What is a tiling window manager? Windows fill the screen without overlapping, steered by keys. How i3, Sway and Hyprland work, and what web apps borrow."
h1: "What is a tiling window manager?"
mainKeyword: "what is a tiling window manager"
kind: what-is
draft: false
published: 2026-12-13
updated: 2026-12-13
author: n-uf
takeaways:
  - "A tiling window manager places windows side by side in frames that fill the screen and never overlap; a floating one lets windows overlap and sit wherever you drop them."
  - "i3 is an X11 window manager, and Sway and Hyprland are Wayland compositors; each tiles windows, and each still has a way to float one (i3's guide uses dialogs as the example)."
  - "Windows and macOS snap windows into halves or zones, and add-ons go further: FancyZones adds zones you define, and yabai is a tiling window manager for macOS. None of that is tiling by default."
  - "Tiling costs setup and learning time, which i3's own page says is aimed at advanced users and developers."
  - "Web apps with many panes face the same problem, and a layout tree answers it; hypr-tiling is n-uf's React take on that, with no floating windows and an active-development warning."
faq:
  - q: "What is the difference between a tiling and a floating window manager?"
    a: "A tiling window manager sets each window's position and size itself, in frames that fill the screen and never overlap. A floating (stacking) one lets windows overlap and sit wherever you move them. Most tiling managers still float a window on request; i3's guide says floating suits dialogs such as Save as."
  - q: "Why use a tiling window manager?"
    a: "To stop moving and resizing windows by hand. New windows take a slot in the layout, the layout re-flows when one closes, and you move between windows, layouts and workspaces with the keyboard. The cost is configuration and learning the key bindings."
  - q: "Are tiling window managers worth it?"
    a: "It depends on how you work. If you keep several windows open side by side all day and are happy to edit a config file, many people find it pays off; if you mostly use one app at a time, the snapping built into Windows and macOS may be enough. Trying snap layouts first is a cheap test."
  - q: "Does Windows or macOS have a tiling window manager?"
    a: "Not by default. Microsoft's pages describe snap layouts and snap groups, and its PowerToys FancyZones snaps windows into zones you define. Apple's page describes placing a window in one half of the screen. yabai (macOS) calls itself a tiling window manager, and Wikipedia's list names komorebi and GlazeWM for Windows; you install them yourself."
  - q: "Is Hyprland a tiling window manager?"
    a: "Yes, in practice. Its README calls it a dynamic tiling Wayland compositor, and on Wayland the compositor does the window manager's job. The same README lists tiling, pseudotiling, floating and fullscreen windows, and its wiki names five layouts: Dwindle, Scrolling, Master, Monocle and custom ones."
sources:
  - title: "Tiling window manager (Wikipedia)"
    url: "https://en.wikipedia.org/wiki/Tiling_window_manager"
    checked: 2026-11-30
  - title: "i3 window manager home page"
    url: "https://i3wm.org/"
    checked: 2026-11-30
  - title: "i3 user guide"
    url: "https://i3wm.org/docs/userguide.html"
    checked: 2026-11-30
  - title: "Sway home page"
    url: "https://swaywm.org/"
    checked: 2026-11-30
  - title: "Hyprland home page"
    url: "https://hypr.land/"
    checked: 2026-11-30
  - title: "Hyprland wiki: Layouts (index of layouts)"
    url: "https://wiki.hypr.land/Configuring/Layouts/"
    checked: 2026-11-30
  - title: "Hyprland wiki: Dwindle layout"
    url: "https://wiki.hypr.land/Configuring/Layouts/Dwindle-Layout/"
    checked: 2026-11-30
  - title: "Hyprland wiki: Master layout"
    url: "https://wiki.hypr.land/Configuring/Layouts/Master-Layout/"
    checked: 2026-11-30
  - title: "Hyprland README (GitHub)"
    url: "https://github.com/hyprwm/Hyprland"
    checked: 2026-11-30
  - title: "yabai README (GitHub)"
    url: "https://github.com/koekeishiya/yabai"
    checked: 2026-11-30
  - title: "Microsoft Support: Snap your windows"
    url: "https://support.microsoft.com/en-us/windows/snap-your-windows-885a9b1e-a983-a3b1-16cd-c531795e6241"
    checked: 2026-11-30
  - title: "Microsoft Learn: PowerToys FancyZones"
    url: "https://learn.microsoft.com/en-us/windows/powertoys/fancyzones"
    checked: 2026-11-30
  - title: "Apple Support: Work in multiple windows on Mac"
    url: "https://support.apple.com/guide/mac-help/work-in-multiple-windows-mchlp2469/mac"
    checked: 2026-11-30
  - title: "react-mosaic README (GitHub)"
    url: "https://github.com/nomcopter/react-mosaic"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling README at v26.11.13 (Not yet stable box, tree, workspaces, install, Tailwind)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/README.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling CHANGELOG at v26.11.13"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-11-30
  - title: "hypr-tiling documentation (concepts)"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling on npm (peer dependencies, licence field)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-11-30
related:
  - /
  - /blog/react-mosaic-alternatives
  - /use-cases/react-dockable-panels
---

What is a tiling window manager? It's the part of a desktop that places application windows in frames that together fill the screen and never overlap, and re-flows them as windows open and close. Most people meet one on Linux (i3, Sway, Hyprland) and drive it from the keyboard. Out of the box, Windows and macOS only snap windows into halves or preset layouts. Web apps with many panes borrow the same idea.

The desktop side comes first below, from each project's own pages as read on 30 November 2026. Then the idea moves into the browser.

## What is a tiling window manager, and how is it unlike a floating one?

On most desktops, windows float. They overlap, you drag one wherever you like, and the one you clicked last sits on top. Wikipedia calls this stacking, and it's what Windows and macOS do by default.

A tiling window manager takes that job away from you. Wikipedia's definition is that it arranges windows into non-overlapping frames, often by rules, instead of letting you drag them freely. Open a second window and the first shrinks to make room. Close one and the rest grow into the gap.

Wikipedia separates two kinds:

- **Dynamic tiling** places windows by preset layouts, usually a main area and a secondary area, and lets you switch between layouts.
- **Manual tiling** has no preset layouts: you decide where each window goes.

The idea is older than Linux. Wikipedia dates the first tiled windowing system to Xerox PARC's CEDAR in 1982, and notes that Windows 1.0 tiled its windows in 1985 before Windows 2.0 switched to overlapping ones. Overlapping won the desktop, and tiling stayed popular with people who live in terminals and editors.

Even a tiling manager keeps a way out. i3's user guide says floating windows are placed and sized by hand, suit dialogs such as "Save as" and always stay above tiled ones. So the question isn't tiling or floating. It's which one is the default.

## How do i3, Sway and Hyprland differ?

All three are mostly used on Linux. Their pages describe them like this.

**i3** calls itself a tiling window manager for X11, written from scratch, that uses a tree structure to arrange windows. Its user guide says everything in the tree is a container: either one application window or a split container holding other containers. A split container has a layout: `splith` or `splitv` give equal space side by side or stacked, `stacking` shows only the focused window under a list of titles, and `tabbed` is the same with a single row of tabs. A new window splits the focused space in half, and you can choose the direction first. Workspaces group windows, and `$mod+number` switches to one. The configuration is a plain file named `config`. The home page says i3 is primarily aimed at advanced users and developers.

**Sway** calls itself a tiling Wayland compositor and a drop-in replacement for i3. Its page says it works with an existing i3 configuration, and that you can rearrange windows using only the keyboard. It's built on wlroots, a base other Wayland compositors use.

**Hyprland**'s README calls it a dynamic tiling Wayland compositor "that doesn't sacrifice on its looks", and its home page lists animations, live-reloading configuration, window groups, special workspaces and touchpad gestures. Its wiki names five layouts: Dwindle, Scrolling, Master, Monocle and custom ones. Dwindle keeps every window of a workspace in a binary tree, in the manner of BSPWM, and picks each split's direction from the width-to-height ratio of the parent node; an option makes a direction permanent. Master splits a workspace into a master area and a stack of other windows. By default the master sits on the left, and its share of the screen defaults to 0.55.

| | i3 | Sway | Hyprland |
|---|---|---|---|
| Describes itself as | A tiling window manager for X11 | A tiling Wayland compositor, a drop-in replacement for i3 | A dynamic tiling Wayland compositor |
| How windows are placed | A tree of containers: `splith`, `splitv`, `stacking`, `tabbed` | Not detailed on its home page; it takes an i3 configuration | Layouts: Dwindle, Scrolling, Master, Monocle, custom |
| Floating windows | Yes, toggled per window | Not stated on its home page | Listed with tiling and fullscreen in the README |
| Configuration | A text file named `config` | Reads an existing i3 configuration | A config format with live reload |

"Not stated" means the project's home page doesn't say, not that the feature is missing. The Hyprland README lists a BSD-3-Clause licence, and i3's page says BSD.

## Does Windows or macOS have one?

Not by default, but both have a halfway version.

Microsoft's support page describes snap layouts, which offer "predetermined layouts" for your open windows, and snap groups, which let you restore a set of snapped windows together. You reach them by hovering over a window's maximize button, pressing Win+Z, or dragging a window to an edge. Microsoft's PowerToys includes FancyZones, which its docs describe as a window manager utility: you define zones, and a window you drag, with Shift held by default, snaps into one. The zones are targets for windows you place; they aren't a layout that re-flows when a window closes.

Apple's page for working with multiple windows describes hovering over the green button and choosing the left or right half of the screen, and says dragging a window near another aligns the two without overlap.

If you want real tiling there, you install it. yabai's README calls it a tiling window manager for macOS based on binary space partitioning, controlled from a command-line interface. It asks for Accessibility permission, and some features need System Integrity Protection partly disabled, which the README marks as optional. Wikipedia's list also names GlazeWM and komorebi for Windows and Amethyst for macOS.

## Are tiling window managers worth it?

That depends on your day. These are the trade-offs as we read them, not a measurement.

What you get: windows never hide each other, the layout comes back the same way each time, and everything is reachable without the mouse. If you keep an editor, a terminal and a browser side by side all day, that adds up.

What it costs: you write and tune a configuration file, you learn key bindings (i3's guide builds them on a `$mod` key that defaults to Alt), and some programs still want floating windows. i3's own page says it targets advanced users. On a small laptop screen, three tiles can each get too little room.

A cheap test is to use the snapping you already have for a week. If you reach for it constantly, a tiling manager is the next step; if you don't, it probably isn't worth the setup.

## Why would a web app want one?

A browser tab is a single window, but many apps put a whole desktop inside it: an editor beside a preview and a console, a trading screen of charts and order tickets, an operator console of logs and alerts. Those apps hit the same questions a desktop does. Who decides each panel's size and position? What happens when a panel is added or closed? Can the user rearrange them and have the arrangement come back?

The tiling answer carries over: keep the layout as a tree of splits, fill the available space and re-flow when something changes. react-mosaic's README describes itself that way, as a React tiling window manager. If you're choosing between such libraries, the [react-mosaic alternatives](/blog/react-mosaic-alternatives) article compares them against docking managers and split panes. {{live:/blog/react-layout-library}}For a wider map that also covers grids, see [how to choose a React layout library](/blog/react-layout-library).{{/live}}

## hypr-tiling, the idea as a React component

hypr-tiling is a tiling layout engine for React, made by n-uf. It's the library behind the [react tiling window manager](/) on this site's home page, and its interaction model is inspired by [Hyprland](https://hypr.land/). We credit Hyprland for the ideas; Hyprland's authors have no part in hypr-tiling.

One component, `TilingRenderer`, draws a layout tree. The tree is plain JSON with three node kinds: a `leaf` (one pane), a `split` (two children divided by a ratio along an axis) and a `group` (leaves stacked behind a tab strip). Your app keeps the tree in its own state, and every change comes back through `onLayoutChange`. The [concepts section of the docs](/docs/concepts) explains the three ideas in a page.

Here's how the desktop vocabulary lines up:

| Desktop tiling | In hypr-tiling |
|---|---|
| A tree of containers (i3) or a binary tree (Hyprland Dwindle) | A tree of leaves, splits and groups you own as JSON |
| `tabbed` or `stacking` layout; Hyprland window groups | A group: leaves stacked behind a tab strip |
| Resize with the keyboard or a drag | Drag a divider, or pin a pane to a pixel size |
| Move or swap windows | Drag a pane to swap it, insert it beside another or stack it into a group |
| Fullscreen | Maximize a pane without rewriting the tree; Escape restores it |
| Keyboard focus between windows | Directional focus, a pane switcher and a move mode, behind a remappable keymap |
| Workspaces | Workspaces: several trees over one pool of panes, switched by tab or, once you opt in, by Alt+1 to 9 or a swipe |
| Floating windows | None: every pane sits in the tree |

The [dockable panels](/use-cases/react-dockable-panels) page builds the drag-beside and drag-into-tabs part, and the [drag-and-drop dashboard](/use-cases/react-drag-and-drop-dashboard) page builds a screen users rearrange and save.

Know the limits before you try it:

- **Not yet stable.** The package README opens with that warning: the API, theming and saved layout format aren't final, versions are dates (`YY.M.R`) rather than semantic versions, and any release may break things. It names Dockview and react-mosaic as the stable choices.
- **React 19, and Tailwind for the built-in themes.** The peer range is `^19`. Layout works without Tailwind, but the default theme, like every built-in one, is built from Tailwind utility classes, so your app's Tailwind build has to scan the package, or you pass your own theme; otherwise the pane chrome stays unstyled.
- **No floating windows.** There are no pop-out or free-positioned windows and no docking to the screen's edge.
- **Source-available, not open source.** The licence is PolyForm Perimeter 1.0.1: internal and commercial use is fine, a product that competes with hypr-tiling is not.
- **Phones.** On a touch screen a pane drag starts with a long press. Since 26.11.13, with `config.fold` set (it's off by default), a split that doesn't fit folds into a spine you open with a tap or a swipe. While the layout folds, a mouse or a pen can still move a pane drawn open; on touch a swipe there turns a fold instead.

If that fits, the [quickstart](/docs/quickstart) is a single component to paste in.

hypr-tiling is independent of Hyprland, i3, Sway, yabai, Microsoft and Apple. It isn't affiliated with any of them, and none of them endorses it.
