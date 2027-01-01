<!-- Source of truth: docs/wiki/ in https://github.com/Rookro/RookReader. Edit it there (same PR as the code change); the GitHub Wiki is overwritten on every release. -->

Welcome to the RookReader User Guide. This document provides detailed information on how to use the application.

**Contents:** [Installation & Setup](#installation--setup) · [Basic Usage](#basic-usage) · [Page Display](#page-display) · [Continuous Reading](#continuous-reading-auto-open-adjacent-book) · [Bookmarks](#bookmarks) · [Bookshelf Management](#bookshelf-management) · [Tagging System](#tagging-system) · [Reading History & Resume](#reading-history--resume) · [Novels (EPUB)](#novels-epub) · [Settings & Customization](#settings--customization)

## Installation & Setup

Pre-built binaries and installers for RookReader are available on our [GitHub Releases page](https://github.com/Rookro/RookReader/releases/latest).

### Windows

Download the `RookReader_x.x.x_x64-setup.exe` from the Releases page and run the installer.

### Linux

We provide various packages on the Releases page depending on your distribution:
- **Debian/Ubuntu/Mint**: Download the `.deb` file and install via `sudo dpkg -i <filename>`.
- **Fedora/RHEL/openSUSE**: Download the `.rpm` file and install via `sudo dnf install <filename>`.
- **Arch Linux/Manjaro**: Download `PKGBUILD` (nothing else is needed) and run `makepkg -si` in the directory containing it.
- **Universal**: Download the `.AppImage` file, make it executable (`chmod +x <filename>`), and run it.

If you encounter startup issues on Linux (such as missing WebKit2GTK dependencies or a blank AppImage window on Wayland), see [FAQ & Troubleshooting](FAQ-&-Troubleshooting#troubleshooting).

## Basic Usage

### Opening Files

You can open comic archives (**zip, cbz, rar, cbr**), PDF documents, EPUB files, and **directories (folders) containing image sequences** by:
- **Clicking** it in the File Navigator (left pane).
- **Dragging and dropping** a file or a folder directly onto the application window while the reader is shown (on the bookshelf, a drop adds the book instead; see *Bookshelf Management*). This is especially useful for quickly viewing a folder full of downloaded manga or comic images without needing to archive them first. While you drag, the window shows that the drop opens the book in the reader.
- **Open file** and **Open folder** in the middle of the reader, while no book is open.

In the File Navigator, one click acts at once:
- A **file** opens as a book.
- A **folder that holds other folders or books** is entered, and the book you are reading stays open. If it also holds images, **Open this folder as a book** above the list opens them.
- A **folder that holds only images** opens as a book.

To see the folders inside a zip/cbz/rar/cbr archive instead of opening it, point at the archive and click the **>** button at the end of its row (**Browse folders**). Right-clicking a folder or an archive offers both: **Open folder** or **Browse folders**, and **Open as book**. The File Navigator's own **Back**, **Forward**, **Up one level** buttons and path box all work across the archive boundary.

#### Folders inside archives

Each folder inside a zip/cbz/rar/cbr archive is treated as a **book of its own**. Opening the archive itself shows only the pages sitting directly inside it; archives without folders behave as before. Two related behaviors:
- **Open the folder inside an archive automatically** (Settings → Reader, on by default): when an archive holds no pages of its own and wraps them in a single folder (`comic.zip` → `Comic/`), that folder is opened in one click. Nested single folders are followed all the way down.
- A folder or archive with **no readable pages** is not recorded as a book. The File Navigator moves into it so you can pick a folder inside. The message "The book contains no readable pages." is shown as well, except when you clicked an archive in the File Navigator and it has folders to pick from.

Password-protected files inside a zip/cbz/rar/cbr archive are skipped: the rest of the archive opens without them. In a *solid* rar/cbr archive the files after the first protected one cannot be read either and are skipped too.

### Reader Layout

![Reader layout](https://github.com/Rookro/RookReader/blob/main/docs/images/reader_screenshot.png?raw=true)

The reader is made up of four areas:
- **Top app bar** — from left to right:
  - **Move to Bookshelf** — switch to the bookshelf view.
  - **Back / Forward** — return to the books you opened before, in the order you opened them (this is separate from the folder history of the File Navigator).
  - **Title box** — shows the title of the current book. Click it, or go to it with `Tab`, to see the book's full path, already selected: copy it, or type or paste another full path and press `Enter` to open that book (right-click for cut/copy/paste). If a book failed to open, press `Enter` in the box to try it again.
  - **Beta** — a mark shown while an EPUB novel is open (see *Novels (EPUB)* below).
  - **Add / Remove bookmark** — bookmark the current position (see *Bookmarks* below).
  - **Toggle two-page spread** — switch between single-page and two-page view. Disabled for EPUB novels.
  - **Shift the spread pairing** — shift which pages share a screen by one page; click again to reset (see *Two-Page Spread* below). Disabled in single-page view and for EPUB novels.
  - **Direction toggle** — switch the current book between **Right-to-Left** (for Japanese comics) and **Left-to-Right**. The choice is remembered **for that book**. Disabled for EPUB novels, which follow their own writing direction (see *Novels (EPUB)* below).
  - **Toggle the loupe** — magnify the part of the page under the mouse pointer; click again to turn it off (see *Magnifier (Loupe)* below). Disabled for EPUB novels and while no book is open.
  - **Full screen** — show only the page, on the whole screen (see *Full Screen* below).
  - **Settings** — open the settings window.
- **Side panels** (left): switch between them with the side tabs (from top to bottom). Click a tab to open its panel. Clicking the **active tab** again collapses the panel, and clicking once more reopens it — useful for maximizing the reading area. The panels can also be used from the keyboard (see *Keyboard Shortcuts & Controls*).
  - **File Navigator** — browse folders and archives, and open files (see *Opening Files*). An icon in front of each name tells folders, archives, PDF documents and EPUB files apart. Its own bar has **Home folder**, **Back**, **Forward**, **Up one level** and **Refresh** buttons, a **sort order** menu (Name (A→Z / Z→A) or Date (Oldest / Newest first)), a path box for the folder being shown, and a search box that filters the list.
  - **Pages** — shows small pictures of the pages of the current book, from left to right, each with its page number and file name (PDF pages have only the number); click one to jump to it. The wider the panel, the more pages stand side by side. The pictures appear one after the other, after the pages you read. In a solid RAR archive only the pages you read, and those loaded ahead, get a picture, as long as they are in the image cache. For EPUB novels the panel lists the sections, named after the table of contents. In two-page view both pages currently on screen are highlighted.
  - **History** — recently read books, the one opened last first (shown only when reading history is enabled). Each entry shows the cover, the title, how far you read (the page, in a two-page spread the later one, or for EPUB novels a percentage) and when you last opened the book. Click an entry to open it. It keeps its place while you look at the list and moves to the top when the list is shown again; a book opened elsewhere moves to the top at once. A search box filters the list, and right-clicking an entry offers **Open** and **Remove history**. **Clear all history** in the panel's header removes every entry after a confirmation; this also resets the saved reading positions and the progress shown on bookshelf covers, while books, bookmarks, collections, tags and series are kept. The same action is in **Settings → Reader**, where it is available while reading history is off.
  - **Bookmarks** — the bookmarks saved in the current book, in comics and PDF documents with a picture of the page (see *Bookmarks* below).
  - **Series** — the volumes of the current book's series, in series order (shown only while the current book is in a series). The panel shows the name of the series and which of its books is open, for example `12 / 14`. Each entry shows the cover, the title and how far you read. Click an entry to open it where you left off. The order and the name are changed on the bookshelf (see *Series*). When you open a book that is in no series while this tab is selected, the File Navigator takes its place; the tab is selected again with the next book of a series, unless you chose another tab meanwhile.
- **Reading area** (center) — where pages are displayed. If a page cannot be read, the reason is shown in its place. While no book is open, or when a book could not be opened, it has the buttons **Open file**, **Open folder** and **Move to Bookshelf** and lists the supported formats.
- **Page slider** (bottom) — drag to quickly jump to any page in the current book. The number beside it tells the page on screen, and both pages of a two-page spread, for example `2 - 3 / 10`. Click the number, type another one and press `Enter` to go to that page; `Esc` or a click elsewhere cancels. In EPUB novels the numbers are those of the sections. After you moved the slider with the arrow keys, `Esc` gives the keys back to the page.

The window title shows the name of the open book (for a folder inside an archive, the archive and the folder, for example `comic.zip/Vol.1`), so the taskbar and the window switcher tell you what you are reading.

### Keyboard Shortcuts & Controls

The table shows the default keys, clicks and mouse buttons. Every key, the left and right clicks in the reading area, and the middle, back and forward mouse buttons can be changed in **Settings → Shortcuts** (see *Shortcuts* below).

| Action | Mouse | Keyboard |
| :--- | :--- | :--- |
| **Next Page** | `Left click` in the reading area (see *Click to turn pages* below the table) or Scroll Down | `Left Arrow` or `Right Arrow` (see the note below), `Down Arrow`, `Space`, `Page Down` |
| **Previous Page** | `Right click` in the reading area, or Scroll Up | `Right Arrow` or `Left Arrow` (see the note below), `Up Arrow`, `Shift+Space`, `Page Up` |
| **First / Last Page** of the book | — | `Home` / `End` |
| **Next / Previous book** (whatever *Auto-open adjacent book* is set to) | — | `Ctrl+Page Down` / `Ctrl+Page Up` |
| **Toggle two-page spread** (comics) | — | `S` |
| **Shift the spread pairing** (comics, in two-page view) | — | `Shift+S` |
| **Direction toggle** (comics) | — | `D` |
| **Add / Remove bookmark** | — | `B` |
| **Show / hide the side panel** | — | `P` |
| **Move between the reader and the side panel** | — | `F6` / `Shift+F6` moves to the side panel (showing it if hidden); `F6` / `Shift+F6` or `Esc` moves back |
| **Switch side panel** (while in the side panel) | Click a tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` (next / previous) |
| **Back / Forward** through the books you opened | `Mouse Back` / `Mouse Forward` | — |
| **Toggle the loupe** (comics) | `Middle button` | — |
| **Switch to the bookshelf** / back to the reader | **Move to Bookshelf** / **Return to reader** | `L` |
| **Open the settings window** | **Settings** | `Ctrl+,` |
| **Full screen** on or off | **Full screen** / **Exit full screen** | `F11` |

Each notch of the mouse wheel turns one page, even when you spin it quickly. A touchpad turns one page for each notch's worth of scrolling within one swipe (a swipe ends after a pause of about 0.1 s), so a light swipe shorter than that turns nothing, and mostly sideways movement turns nothing. In novels pages turn at most about ten times a second, so a fast spin or a flick turns fewer pages. A scroll that reaches the first or last page stops there. While a dialog is open, clicks and the wheel on it do not turn the page behind it.

The keys and the mouse side buttons work in the reader view, for comics and EPUB novels alike, except where the table says comics:

- The Next / Previous Page keys keep turning while held. At the first or last page they go on to the adjacent book like a click does (see *Continuous Reading*). In a comic they turn a whole spread in two-page view. `Home` and `End` stay within the book; in two-page view `End` shows the whole last spread. `Ctrl+Page Down` / `Ctrl+Page Up`, `S`, `Shift+S`, `D`, `B`, `P`, `L`, `F6` / `Shift+F6`, `Ctrl+,` and `F11` act once per press.
- Each key does what the matching button does. In an EPUB novel `S`, `Shift+S` and `D` do nothing.
- The side buttons work anywhere in the reader view, including over the File Navigator, where they still go through the books you opened rather than the folders.
- Except for `Ctrl+,`, `F11` and `F6` / `Shift+F6`, the keys do nothing while you type in the top app bar's title box or a page number beside the slider; `Esc` undoes an edit or leaves the box, and `F6` / `Shift+F6` and `F11` discard an unsubmitted edit. In the side panel's path box and search boxes, only the side panel's keys, `Ctrl+,` and `F11` work (see *In the side panel* below). The keys, the side buttons and clicks do nothing while a dialog or a menu (such as a bookmark's right-click menu) is open.
- Letter keys work with Caps Lock on. `Ctrl`, `Alt` and `Meta` must be held exactly as a shortcut names them. When `Shift` is the only modifier held, it is ignored for a key that has no `Shift` shortcut of its own, so `Shift+Left Arrow` still turns the page, while `Shift+Space` and `Shift+S` run their own shortcuts. In the settings window, `Shift` must match too.
- The loupe's toggle key is an ordinary shortcut: it toggles the loupe while a comic is open (a mouse button or a click only over the reading area). In a novel, or for a mouse button anywhere else, it does nothing, and the key keeps no second meaning.
- The keys go back to the reader when you leave the side panel with `F6` / `Shift+F6` or `Esc`, click a row, a tab or a button in it, or close a row's menu opened with a right-click: `Space` then turns the page rather than pressing the row.
- On a button or dropdown you reached with the keyboard (for example with `Tab` to the toolbar), `Space` and `Enter` activate the control instead of running a shortcut bound to them; on a link reached with the keyboard, `Enter` follows it. Clicking anywhere clears that keyboard-control mode so the shortcuts run again. This holds in the reader, the side panel and the bookshelf. In the settings window, a bare `Space` or `Enter` always goes to a focused button, tab or dropdown, a bare `Enter` always goes to a link, and a bare `Space` always goes to a switch, however it got the focus.

> [!NOTE]
> The behavior of the `Left Arrow` and `Right Arrow` keys adapts automatically based on the reading direction (Right-to-Left vs. Left-to-Right) selected via the toggle button in the top app bar or the `D` key. For Japanese vertical reading (Right-to-Left), the Left Arrow goes to the Next Page, and the Right Arrow goes to the Previous Page.

**Settings → Reader → Click to turn pages** sets the left and right clicks in the reading area. With **Anywhere** (the default), a left click anywhere in the reading area turns to the next page. With **By side of the page**, a left click on the half of the reading area you read towards turns forward, and on the other half back (Right-to-Left: left half forward; Left-to-Right: right half forward); the middle of a two-page spread is the dividing line. With either, a right click turns to the previous page. In EPUB novels, clicks on the margins around the text count too. When you change these clicks (without modifier keys) in **Settings → Shortcuts** so that they match neither mode, the setting shows **Custom**, and choosing a mode from there asks first, since it replaces them; clicks with `Ctrl`, `Alt`, `Shift` or `Meta` are kept.

A click with `Ctrl`, `Alt`, `Shift` or `Meta` held that has no shortcut of its own where you click acts as the same click without them, so `Ctrl`+click still turns the page. The `Menu` key and `Shift+F10` do not turn pages.

In the side panel:

- `Up Arrow` / `Down Arrow`, `Home` / `End` and `Page Up` / `Page Down` move through the panel's list. `Enter` does what a click on the entry does (open the book, or go to the page or bookmark) and returns to the reader. When it enters a folder, you stay in the list. Among the pictures of the **Pages** panel, `Left Arrow` / `Right Arrow` also move, by one page.
- In the File Navigator, `Right Arrow` always enters a folder or a zip/cbz/rar/cbr archive, and `Left Arrow` goes up to the parent folder. In a folder that holds only images, `Right Arrow` leads to **Open this folder as a book**: `Enter` opens it, and `Left Arrow` goes back.
- In a search box, `Esc` first clears the text; in the File Navigator's path box, it first undoes your edit. The next `Esc` returns to the reader. Leaving the File Navigator's path box with `F6` / `Shift+F6`, `Shift+Esc`, `Ctrl+Tab` or `F11` also discards an unsubmitted edit.
- In the File Navigator, History and Bookmarks, the `Menu` key or `Shift+F10` opens the entry's right-click menu next to it. After you choose an item with the keyboard or close the menu with `Esc` or `Tab`, you are back in the list, except after **Open**, **Open as book** or **Jump**, which return to the reader; a click on the menu or outside it also returns to the reader. The **Rename** dialog, used from the keyboard, also brings you back to the bookmark.
- In every side panel, the highlighted entry shows the same tooltip as when you point at it.
- The reader's shortcuts do not work while the side panel has focus, so `Space` and the arrow keys do not turn the page. `L` still switches to the bookshelf (except while you type in a search or path box), `Ctrl+,` still opens the settings window, and `F11` still turns full screen on or off.
- The File Navigator has commands for the parent folder, the home folder, back, forward, refresh and the path box. They have no key by default; bind them in **Settings → Shortcuts**. They work only while the File Navigator is the shown panel.

## Page Display

### Reading Direction

Every book remembers its own page direction. The first time a book is opened it uses the **Default page direction** from **Settings → Reader** (Right-to-Left by default). Pressing the **direction toggle button** in the top app bar switches the direction for **that book only** and the choice is saved, so other books in your library are unaffected.

EPUB novels are the exception: their direction comes from the book itself (see *Novels (EPUB)*), and the toggle button is disabled while a novel is open.

### Two-Page Spread

RookReader can display two pages side by side, like an open book. Turn the view on or off with the **Toggle two-page spread** button in the top app bar; the spread follows the book's reading direction.

Which pages share a screen is worked out from where each page falls in the printed book, so the pairing is the same whether you reach a page by turning, by dragging the slider, from the Pages list, or from a bookmark. Books that contain a double-page illustration work out on their own whether the archive starts with the cover.

- **Show the initial page in single-page view** (**Settings → Reader**, on by default) shows the cover on its own rather than paired.
- For books that offer no clue about their pairing, press **Shift the spread pairing** in the top app bar to shift the pairing by one page; press it again to reset. Pressed again right away, it returns you to the spread you were on. The shift is remembered the next time you open that book.

### Full Screen

Press **Full screen** in the top app bar or `F11` to read with nothing but the page on the screen. For a moment, a hint says how to use it.

- **Toolbar and page slider**: rest the mouse pointer at the top edge of the screen for the toolbar, or at the bottom edge for the slider. They lie over the page, which keeps its size, and go away when the pointer leaves them. A click at the very edge still turns the page.
- **Side panels**: rest the pointer at the left edge for the side tabs, and click a tab to open its panel. The panel stays open until you click its tab again, press its **Close** button or `Esc`, or click the page (which turns no page then). `P` and `F6` open it too. Whether the side panel is shown in the window does not change.
- **Leave** with `F11`, with **Exit full screen** in the toolbar, or with `Esc` when no panel is open. In a text field, `Esc` first does what it always does there.
- **Page turning and the loupe** work as in a window.
- **When a shortcut changes something the toolbar would show**, that is a bookmark, the two-page spread, its pairing or the page direction, a short message at the top says what it is now.
- **On the bookshelf**, everything is shown as usual. `F11` and the **Exit full screen** button in the top bar leave full screen there; `Esc` does not.
- While no book is open, or when a book could not be opened, the toolbar and the side panels stay on the screen.

RookReader always starts in a window. If you close it in full screen, the window opens next time with the size it had before.

### Magnifier (Loupe)

Magnify part of a page to read small text or inspect fine detail. Press **Toggle the loupe** in the top app bar, or use the configured key, mouse button or click — the **middle mouse button** by default — then move the cursor over the page to magnify the area under it. The loupe is hidden while the cursor is outside the reading area. Switched on with a keyboard key, the loupe appears where the cursor last was over the reading area, or in the middle of the reading area if the cursor has not been over it. Press again to turn it off. The loupe draws the page with as much of its original detail as the zoom level can show, so detail that was shrunk to fit the window becomes readable. You can change the **zoom level** (default 2×) and the **size (radius, default 200 px)** in **Settings → Reader**, and the toggle key or button (the middle, back or forward mouse button, a left or right click in the reading area or in one half of it, or a keyboard key, alone or combined with Ctrl, Alt, Shift or Meta) in **Settings → Shortcuts**.

## Continuous Reading (Auto-open Adjacent Book)

When you reach the end of a volume in a multi-volume series, RookReader can automatically open the **next book** so you can keep reading without returning to the bookshelf or file list. Paging back from the first page opens the **previous book**. This works in comics and in EPUB novels, including in a series that has both; in a novel, the first and last page are the first and last screen of its text.

Choose a mode under **Settings → Reader → Auto-open Adjacent Book**:

| Mode | Behavior |
| :--- | :--- |
| **Off** | Do nothing at the start/end of a book (the page simply stops). |
| **Ask before opening** | Show a confirmation dialog before opening the adjacent book. *(Default)* |
| **Auto-open** | Open the adjacent book immediately. |

- Turning the page forward on the **last page** opens the next book on its **first page**; turning back on the **first page** opens the previous book on its **last page**. This works with clicks, the scroll wheel, and the Next / Previous Page keys; a scroll that reaches the first or last page stops there, and scrolling again after a short pause goes on to the adjacent book. A short notification appears while the book is opening.
- `Ctrl+Page Down` / `Ctrl+Page Up` open the next / previous book at any page, whatever the mode is set to, without asking; the next book opens on its first page and the previous one on its last page, like paging past the end. Pressed while a book is still opening, they wait for it and then move on from that book; pressing again during the wait replaces the earlier press.
- A book you only pass through keeps the position you had stopped at; it changes once you turn a page or jump inside the book.
- **Which book is opened next?**
  - **A book in a series**: the next/previous **volume** in the series order, however the book was opened (from a bookshelf, the File Navigator, History, drag & drop, the title box, or restored on startup). Every volume of the series in the library counts, even one that is not in the collection, tag filter or folder shown. At the first or last volume the reader stops there with "This is the first volume of the series." (or "This is the last volume of the series.") instead of continuing into the folder or the bookshelf. The confirmation and the notification say when the book is the next or previous volume in the series.
  - **Any other book opened from a Bookshelf**: the next/previous item **as the bookshelf shows it at that moment**, with the collection, tag, search and sort order chosen there. A series counts as one item: going on opens its first volume, going back its last; of a series that the search found by its volumes, the first or last that matches. While the bookshelf is sorted by **Recently read**, the order is by name instead, because every book you open moves to the top of that list. If the bookshelf does not show the book you are reading, for example because you chose another collection, the order of *All Books* is used. A book opened from the bookshelf goes on along it also after it was restored on startup.
  - **Any other book opened from the File Navigator, History, drag & drop or the title box**, also when it is restored on startup: the next/previous item in the **same folder** (image folders are included), following the File Navigator's current sort order. When the current book is a folder inside an archive, the next/previous folder **inside that archive** is used.

> [!NOTE]
> If a book outside any series has no adjacent book to open, a "No next book found." (or "No previous book found.") message is shown and you stay on the current page.

## Bookmarks

Save any number of positions in a book and jump back to them later.

- **Add a bookmark**: press the **bookmark button** in the top app bar. The bookmark is named after the page number (for novels, after the section title when the book provides one). Press the button again on a bookmarked position to remove it.
  - In a two-page spread the bookmark is saved on the first of the two pages. The button is filled when either page has a bookmark. In a novel it is filled when the start of the bookmarked text is on the screen, even after you change the font or resize the window. Pressing a filled button removes every bookmark on the screen.
- **Use bookmarks**: open the **Bookmarks** tab in the side pane. Click a bookmark to go to it; right-click one for **Jump**, **Rename** and **Remove bookmark**. In the **Rename** dialog, `Enter` confirms the new name. Below the name, the list shows the page, or the section for novels, unless the name already says it.
- Bookmarks work for both comics and EPUB novels. In a novel a bookmark returns you to the exact position in the text.

> [!NOTE]
> Comic bookmarks are stored as page numbers. If an archive is later split into several books (see *Folders inside archives*), a bookmark saved before the split may land on a different page.

## Bookshelf Management

Press **Move to Bookshelf** in the reader's top app bar to open the **Bookshelves** view, where your library is organized into **collections** and **tags**. The left pane lists them; **All Books** shows every registered book. Drag the line between the collections and the tags to give one of them more room; a double-click on it gives both the same height. Press **Return to reader** to go back.

![Bookshelf view](https://github.com/Rookro/RookReader/blob/main/docs/images/bookshelf_screenshot.png?raw=true)

- **Create a collection**: press **New collection** next to the *Collections* heading and give it a name and a custom icon. Each collection needs a name of its own; upper and lower case count as different.
- **Choose a book's collections** with **Set collections** (right-click a book, or select several books first). The collections the book is already in are checked; uncheck one to take the book out of it. With several books selected, a collection that only some of them are in is shown as partly checked; leave it that way to keep it as it is on each book. Press **New collection** below the list to create a collection without leaving the dialog; it is checked, so **OK** adds the books to it.
- **Add books**: drop files and folders from your computer onto the bookshelf, or press **Add books** in the top bar and drop them onto the dialog, or press **Select files** or **Select folders**. Files and folders can be added together, and a folder is added as one book of images. The dialog, and the window while you drag, show which collection or series the books go to. While a series is open, books added in either way are also put in that series, at its end in the order added; a book from another series moves to this one. Added books appear in the current collection (or in *All Books*). While books are being added, the bottom of the left pane shows how many are done. A notification then tells how many were added, how many were already there, and why any could not be added.
- **When there are no books to show**, the middle of the bookshelf says why and has a button for it: **Add books** for an empty bookshelf, collection or series, **Clear filter** when no book has the selected tag, and **Clear search** when the search finds nothing.
- **Search**: type in the search box to filter by title (right-click the box for cut/copy/paste). A series is found by its name and by the titles of its volumes, also by words from both, for example the name and a volume number. When it takes the volumes to find a series, the cover tells how many of them match. The search stays when you open the series, so you see the volumes that match; clear the box to see all of them.
- **Sort**: choose **Sort by** Name (A→Z / Z→A), Date (Oldest / Newest first) or **Recently read**. *Recently read* puts the book you read last first, and a series where its volume read last belongs. Books you never opened follow by name. While **reading history** is turned off, no reading times are recorded, so this order does not change.
- **Cover size**: the buttons **S**, **M** and **L** switch between small, medium and large covers.
- **Select several books**: point at a book and click the checkbox in the upper right corner of its cover. While books are selected, every book shows its checkbox, and a click anywhere on a book selects or deselects it instead of opening it. **Ctrl+click** toggles a book at any time, and **Shift+click** selects a range from the last book you selected; with nothing selected, it selects the book, and the next **Shift+click** selects from there. The action bar that appears lets you **Set collections**, **Set series**, **Set tags** or remove the books (see *Remove books* below) for the whole selection at once; in a narrow window its buttons have shorter labels. Closing a dialog with **Cancel** keeps the selection; only a completed action clears it. Switching collection, tag, series or search clears the selection.
- **Right-click a book** for the same actions on a single book. There you can also **Open** it, and choose **Open file location** to show its file in Explorer or your file manager (for a folder inside an archive, the archive). On one of several selected books, the menu acts on all of them and does not have these two.
- **Remove books**: what this does depends on what the bookshelf shows. A confirmation dialog says so first, and the files on your disk are never deleted.
  - In **All Books**, **Remove from library** takes the book off the bookshelf and deletes its reading position, history, bookmarks and tags. This cannot be undone.
  - In a collection, **Remove from collection** only takes the book out of that collection. It stays in your library.
- **Keyboard**: see *Using the bookshelf from the keyboard* below.
- **Edit a collection or tag** by right-clicking it in the left pane and choosing **Edit**, which changes its name and its icon or color. The books stay assigned.
- **Delete a collection or tag** by right-clicking it in the left pane and choosing **Delete**. A confirmation dialog is shown first; deleting a collection keeps its books in your library.
- The book you are currently reading is marked **Reading** in the upper left corner of its cover, and so is its series. When you open the bookshelf for the first time, or after you started reading another book, the bookshelf goes to that book: it opens its series first if it is in one (a series left open is closed if it is not), and scrolls to it. This only happens when the book is shown in the current collection, tag and search, so going back with the breadcrumb stays put until you return to the reader. If the search found its series only by other volumes, the search is cleared. Otherwise, the bookshelf shows the book you left, where you left it.
- **Go to reading book** in the top bar (only its icon is shown when the window is narrow) takes you to the book you are reading at any time: it opens its series if it is in one, and if the current collection, tag or search hides the book, it switches to *All Books* and clears the search and tag first.

### Using the bookshelf from the keyboard

`L`, `F6` / `Shift+F6`, `Ctrl+F`, `R`, `Ctrl+,` and `F11` below are the defaults and can be changed in **Settings → Shortcuts**; the other keys are fixed.

| Keys | What they do |
| :--- | :--- |
| `L` | Back to the reader |
| Arrow keys, `Home` / `End`, `Page Up` / `Page Down` | Move through the books |
| `Enter` | Open the book, or open the series |
| `Space` / `Ctrl+Space` | Select or deselect the book |
| `Shift+Enter` / `Shift+Space` | Select the range up to the book |
| `Shift` + arrow keys / `Home` / `End` / `Page Up` / `Page Down` | Extend the selection as you move; moving back shrinks it |
| `Ctrl+A` | Select every book shown |
| `Delete` | Remove the selected books, or the book, from the library or the collection shown; on a series, ungroup it (after a confirmation) |
| `Menu` / `Shift+F10` | Open the book's or the series' menu |
| `Esc` | Clear the selection, then leave the series |
| `Backspace` / `Alt+Left Arrow` / `Alt+Up Arrow` | Leave the series |
| `F6` / `Shift+F6` | Move between the left pane, the top bar, the books and, while books are selected, the action bar |
| In the left pane: arrow keys, `Home` / `End`, `Page Up` / `Page Down` | Move through the collections or the tags |
| In the left pane: `Enter` / `Space` | Choose the collection, or turn the tag filter on or off |
| In the left pane: `Menu` / `Shift+F10` | Open **Edit** and **Delete** for the collection or tag |
| `Ctrl+F` | Go to the search box |
| `R` | Go to the book you are reading (opens its series; switches to *All Books* and clears the search and tag if it is hidden) |
| `Ctrl+,` | Open the settings window (or bring it to the front) |
| `F11` | Turn full screen on or off |

- In the search box, `Enter` goes to the first result, and `Esc` first clears the text, then returns to the books. `Esc` on any other control returns to the books.
- In the top bar, `Tab` stops once at the buttons **S**, **M** and **L**: the arrow keys move between them, and `Enter` or `Space` chooses the size.
- When you come back from the reader, the focus is on the book you left, or on the book you are reading if you started another one.
- The focused book is marked with a ring only while you use the keyboard; it stays visible on selected books and on the book being read.
- `Delete` and the menu key act on the selected books when there are any, and on the focused book otherwise. On a series, they act on the series.
- After a menu or a dialog closes, the focus is back on the book it came from (after **Open** on a series, on its first volume), or on the book now in its place if that book is gone.

In the dialogs:
- **Set series**, collection icons and tag colors: the arrow keys move the choice; `Tab` moves to the next control.
- `Enter` in a name field creates or saves the collection, tag or series. In **Set series**, `Esc` in the new series field cancels only the new series.
- **Edit Series Order**: `Tab` to a book's handle, `Space` or `Enter` to pick it up, the arrow keys to move it, `Space` or `Enter` to drop it, `Esc` to cancel the move (a second `Esc` closes the dialog).

### Series

Group the volumes of the same title into a **series** with **Set series** (create a new series or pick an existing one). Each series needs a name of its own; upper and lower case count as different. To change the name, right-click the cover and choose **Rename Series**, or open the series and press the pencil next to its name in the top bar. A series appears as a single stacked cover on the bookshelf; the bar below its name shows how much of its volumes you have read, of those in the chosen collection and tag. Open it with a click, or with **Open** in its right-click menu, to see the volumes, and use **Edit Series Order** (**Edit order** in the top bar while the series is open, or by right-clicking its cover) to drag the volumes into reading order. It lists every volume of the series, including volumes that are not in the collection shown. The series order lets *Auto-open Adjacent Book* follow the correct volume order however a volume was opened, regardless of file names. Right-click the cover and choose **Ungroup series** (after a confirmation) to show the books individually again without deleting them. Choosing a collection in the left pane, even the one already shown, or deleting the collection you are in closes the open series and returns to the top of the bookshelf. Choosing a tag keeps the series open and shows only its volumes that carry the tag.

## Tagging System

Categorize your collection using tags.
- Press **New tag** next to the *Tags* heading to create a tag with a name and a color; each tag needs a name of its own, and upper and lower case count as different. Then assign tags to books with **Set tags** (right-click a book, or select several books first). With several books selected, a tag that only some of them have is shown as partly checked; leave it that way to keep it as it is on each book. Press **New tag** below the list to create a tag without leaving the dialog; it is checked, so **OK** adds it to the books.
- A book shows its tags as colored dots below its title. Point at the dots to see the names of all its tags; the one you point at has a frame. `+N` stands for tags that have no dot of their own. When you move to a book with the keyboard, the names are shown next to it with its title (up to six).
- Click a tag in the left pane to show only the books carrying it, which makes large collections easy to navigate.

## Reading History & Resume

When **reading history** is enabled (Settings → Reader), RookReader remembers the books you open and the page you stopped on, so reopening a book resumes from where you left off. Of a two-page spread the later page counts, so a book you stopped at such a spread starts at that page when you open it in single-page view. EPUB novels resume at the **exact reading position** in the text, not just the chapter. You can browse and reopen recently read books from the **History** panel in the reader, and **Restore last read book on startup** (Settings → General) reopens the most recent book when the app starts.

## Novels (EPUB)

RookReader opens EPUB files in a dedicated text reader. You can adjust the **font family** and **font size** for novels in **Settings → Reader**.

- **Page direction** is taken from the book itself: the page progression direction it declares, or — when it declares none — the writing mode of its body text (vertically written books turn right-to-left, horizontally written ones left-to-right). The direction toggle in the top app bar is disabled for novels and only shows the detected direction; the page slider follows it too.
- **Two-page spread** controls in the top app bar (**Toggle two-page spread** and **Shift the spread pairing**) are disabled for novels, which handle their own pagination.
- **Bookmarks** and **reading history** return you to the exact position in the text.
- **Links** to web pages and mail addresses open in your browser or mail app. Links inside the book go to their place in it.
- If the file has been moved, deleted or cannot be read, the reader says so instead of showing an empty page.
- If part of the book cannot be read while you are reading (for example, a network drive is disconnected), a message says so and the book reopens where you were; if it still cannot be read, the reader says so.
- Scripts inside an EPUB are never run, so interactive content in a book does not work.

> [!WARNING]
> EPUB novels are a **beta** feature. Complex formatting or custom styling may not render perfectly yet.

## Settings & Customization

Open the settings window with the **Settings** button in the reader's or bookshelf's top app bar, or press `Ctrl+,`. Settings are grouped into tabs: **General, Bookshelf, File Navigator, Reader, Shortcuts, Rendering & Performance, Developer,** and **About**. Settings apply immediately and are shared between windows.

From the keyboard, `Ctrl+,` opens the settings window or brings it to the front. `Ctrl+Tab` and `Ctrl+Shift+Tab` switch tabs (the window's keys can be changed in **Settings → Shortcuts**), and `Up Arrow` / `Down Arrow` / `Home` / `End` in the tab list show the tab they move to. `Esc` closes an open drop-down or dialog first; in a box with an unsaved change (a number field or **Home folder**), `Esc` saves it and keeps the focus (a home folder that is not a full path is not saved, and a message says so); otherwise `Esc` closes the window. `Ctrl+W` closes the window at once.

### General
- **Language**: English / 日本語.
- **Font family**: the font used for the application's own interface.
- **Theme**: System, Light or Dark.
- **Initial view on startup**: Reader or Bookshelf.
- **Restore last read book on startup** (ignored when reading history is off).
- **Check for updates on startup**: when a new version is available, a notification below the toolbar says so and stays until you use or close it. **Details** shows the release notes. On Windows and with the AppImage, **Update Now** downloads and installs the new version and restarts the app. With a deb, rpm or Arch package, **Open Release Page** opens the page to download it from instead. After you close the notification, it appears again the next time you start the app.

### Bookshelf
- **Auto-scroll text**: scroll long titles in the bookshelf. Turn it off if the bookshelf feels slow.

### File Navigator
- **Home folder**: the folder opened by the Home button, as a full path.
- **Watch folders and files for changes**: refresh the list automatically when files change. May cause high load in folders with many files.

The file list's **sort order** (Name (A→Z / Z→A) or Date (Oldest / Newest first)) is chosen in the File Navigator panel itself and is remembered; *Auto-open Adjacent Book* follows it too, except for a book in a series and a book opened from the bookshelf (see *Continuous Reading*).

### Reader
- **Click to turn pages**: Anywhere / By side of the page — whether a left click anywhere turns to the next page, or turns towards the side of the page clicked; a right click turns back with either. It sets the left and right clicks of **Settings → Shortcuts**, and shows **Custom** when the clicks set there match neither (see *Keyboard Shortcuts & Controls*).
- **Auto-open adjacent book**: Off / Ask before opening / Auto-open — see *Continuous Reading*.
- **Default page direction**: Right to left / Left to right — the direction a book turns pages the first time you open it. Changing the direction while reading is remembered for that book only (see *Reading Direction*).
- **Show the initial page in single-page view**: show the cover on its own in two-page view.
- **Open the folder inside an archive automatically** — see *Folders inside archives*.
- **Loupe**: zoom level and radius — see *Magnifier (Loupe)*. The toggle key is in **Settings → Shortcuts**.
- **Font family** and **Font size** (under *Novel*): the font used for EPUB novels.
- **Reading history**: record the books you read and your position in them. While it is off, the books you open are not added to the history.
- **Clear all history**: remove every book from the reading history and reset the saved reading positions and the progress on bookshelf covers, after a confirmation.

### Shortcuts
The **Shortcuts** tab lists every command in groups (page turning, reader, side pane, bookshelf, everywhere, settings window) with its keys shown as chips. A group note tells where it applies: the side pane's commands work while the focus is in the side pane, and the commands under *Everywhere* work in the reader, the side pane and the bookshelf alike. A command can have several shortcuts, or none.

The tooltips of the buttons in the top app bar, the File Navigator and the bookshelf show the first shortcut of their command that is not a click, so they follow your changes. In a novel, the spread and direction buttons show none, since their keys do nothing there.

To add a shortcut, press the add button of the command, then press the key combination, or, for the reader's and the *Everywhere* commands, a middle, back or forward mouse button. For the reader's commands you can also left- or right-click in the dialog's recording box, with or without modifier keys; the **Whole area** / **Left half** / **Right half** buttons then choose which part of the reading area the click acts on. Choose **Save** to keep it. To remove a shortcut, focus its chip and press `Delete`, or use its remove button. The reset button of a command restores its defaults, and **Reset all** restores every command's defaults after a confirmation; your other settings are kept.

If the combination is already used by a command that would clash with it, the dialog names that command and offers **Move**, which takes the shortcut from it. Resetting a command whose default is now used by another one asks the same way. A click on the whole area clashes with the same click on either half, but the two halves do not clash with each other. When the command you are editing already has a click the new one clashes with, the dialog says which ones it **Replaces** there. A mouse button can be used only for the reader's and the *Everywhere* commands, and a left or right click only for the reader's commands.

Some input cannot be recorded: a bare `Esc` (it cancels the dialog), `Tab` and `Shift+Tab` (they move between the dialog's buttons), system keys, input from an IME while composing, and AltGr combinations. A focused list, the book grid or the settings tab list keeps its own action for its navigation keys, so a shortcut on such a key does not act there; the dialog warns about this.

Earlier versions kept the loupe's toggle key in **Settings → Reader**. It is carried over to this tab; if another command used the same key, the loupe keeps it and that command loses it.

### Rendering & Performance
Pages may be PNG, JPEG, GIF, APNG, WebP, AVIF (still images; AVIF image sequences are not supported), BMP, TIFF, PNM (`.pbm`, `.pgm`, `.ppm`, `.pam`, `.pnm`), QOI, DDS or farbfeld (`.ff`). A TIFF with several pages shows its first one. Some TIFFs cannot be read, among them those with JPEG compression in YCbCr colors (common for color scans), a color palette, 4-bit gray, Group 3 fax compression or 32-bit float colors. Of the DDS files, only DXT1, DXT3 and DXT5 can be read. Pages are always rendered at the size they are displayed at, which keeps screentones free of moiré. Animated pages (GIF, APNG, WebP) are the exception: they are never resized, so every frame plays. A page too large to resize in memory (such as 20000 × 20000 pixels) is also shown at its own size; in TIFF, PNM, QOI, DDS or farbfeld format it cannot be shown.
- **Show preview while loading**: display a low-resolution thumbnail until the full page is ready.
- **Maximum image height (px)**: an additional cap on page height. A page taller than this is shrunk to it even when the reader area is taller; `0` lets the reader area alone decide.
- **Resizing method**: the resampling algorithm, from Nearest Neighbor (fastest) to Lanczos 3 (best quality, the default).
- **PDF rendering height (px)**: the height PDF pages are rasterized at before being fitted to the reader area (default 2000). Raise it for large or high-resolution displays; lower it to open PDFs faster. Takes effect the next time a book is opened.
- **Preload page count**: pages loaded ahead in each direction (default 10).
- **Page reader threads**: how many threads may read pages at once; `0` lets the app choose. Formats that allow only one reader (solid RAR, EPUB) stay at one regardless. On a hard disk, pages are read from the disk one at a time automatically, while the threads still decode them in parallel. Takes effect the next time a book is opened.
- **Image cache size (MiB)**: the in-memory page cache (default 1024). Resized pages, and all TIFF, PNM, QOI, DDS and farbfeld pages, are kept as PNG, which is often larger than the original file, so lower this if memory use is a concern; changing it clears the cache.

### Developer
- **Log level** (Trace … Error; restart required) and a shortcut to the **log directory**.

### About
Version, project page, **Check for updates** (shows the release notes of a new version, with the same **Update Now** or **Open Release Page** as the notification at startup), and the third-party licenses of the bundled libraries.

> [!NOTE]
> Numeric settings are validated against their valid range. An out-of-range or non-integer value is rejected and the valid range is shown right below the field.
