# Changelog

[English](CHANGELOG.md) | [日本語](docs/ja_JP/CHANGELOG.md)

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.10.0] - 2027-01-01

### Added

* Comics can now have BMP, TIFF, PNM, QOI, DDS and farbfeld pages. (#529)
  * A book that already contains such files gains pages, so its reading position and bookmarks may point to another page.
  * An archive with such a file next to its only folder now opens with that file as its page, as it already did with a JPEG. Open the folder from the File Navigator to read it.
* Collections, tags and series can now be edited. (#535)
  * Right-click a collection or a tag and choose **Edit** to change its name and its icon or color, or right-click a series and choose **Rename Series**. The books stay assigned.
  * A name that is already used is now reported under the name field, both when creating and when editing. Before, creating one only showed a general error, and the name entered for a collection or a tag was lost.
* The reader's side pane now has a **Series** tab while the open book is in a series. (#544)
  * It lists the volumes in series order, with their covers and how far you read each one, and marks the open one. A click opens another volume without going back to the bookshelf.
* EPUB novels now go on to the next or previous book, as comics do. (#548)
  * Turning the page forward on the last page opens the next book, and turning back on the first page opens the previous one. What happens there follows **Auto-open adjacent book**, which is now under **Page turning** in the settings. By default you are asked first.
  * In a novel, going to a place with the page slider, a bookmark or a link now also works when a page is still turning. Before, it could be ignored, or stop working until you opened the book again.
  * When you hold `Space` until the app asks whether to open the next book, releasing it no longer opens the book. This also applies to comics.
* The reader now has a full-screen mode that shows only the page. (#551)
  * Turn it on and off with the new button in the toolbar or with `F11`, which can be changed in **Settings → Shortcuts**. `Esc` leaves it too.
  * Rest the mouse pointer at the top edge of the screen for the toolbar, at the bottom edge for the page slider and at the left edge for the side tabs. They lie over the page, which keeps its size.

### Changed

* When a part of the app cannot be shown because of an error, only that part is now replaced by a message, with buttons to try again and to open the log folder. The rest stays usable. Before, an English error page took the place of the whole window, and the app had to be restarted. (#530)
* Improved the bookshelf dialogs and the bookmark list. (#532)
  * In **Set collections** and **Set tags**, a click anywhere on a row now checks or unchecks it, not only a click on the checkbox.
  * The **Bookmarks** tab now shows a bookmark's full name in a tooltip, when you point at it or select it from the keyboard.
  * **Set collections** and **Edit Series Order** now say so when their contents could not be loaded. Before, every collection looked unchecked, or the list was empty, without a reason.
* Improved the settings window and the handling of a damaged settings file. (#533)
  * The settings window now opens taller, and its rows wrap when it is narrow. Before, a narrow window had to be scrolled sideways. If you have opened it before, it keeps its last size.
  * Screen readers now announce every setting with its name and description, and a refused number with the reason.
  * When the settings file is damaged and the default settings take its place, a notice now says so, and under which name the damaged file was kept.
* Improved adding books to the bookshelf. (#534)
  * The **Add books** dialog can now pick image folders with **Select folders**. Each folder becomes one book.
  * While books are being added, the left pane shows how many are done.
  * The notification at the end now tells how many of the books were already there.
* Improved the bookshelf's controls. (#538)
  * The size of the covers is now chosen with the buttons **S**, **M** and **L** in the top bar. The slider that covered books, and was hidden while books were selected, is gone.
  * The top bar and the action bar for selected books now fit a narrow window. Before, their texts broke into several lines and covered the books.
  * **Add books** is now also shown while a series is open and adds to that series, as dropping files does. The dialog tells where the books go.
  * An open series can now be renamed from the top bar, with the pencil next to its name.
  * The line between the collections and the tags in the left pane can now be dragged to give one of them more room.
* Improved the bookshelf's covers and selecting several books. (#539)
  * A book's tags are now dots below its title, so they no longer hide the cover. Point at the dots to see the names of the tags.
  * To select a book with the mouse, point at it and click the checkbox in its corner. Before, this needed the `Ctrl` key.
  * While books are selected, a click on another book now adds it to the selection. Before, it deselected all the others.
  * `Shift+click` with nothing selected now selects the book instead of opening it. Selecting a range also works again when its first book is no longer shown.
* Improved opening and browsing in the File Navigator. (#540)
  * A click now acts at once. Before, a click on a folder or an archive waited for a second click.
  * A click on a folder that holds other folders or books now enters it, without an error message and without closing the book you are reading. A folder that holds only images still opens as a book.
  * A double-click no longer enters a folder or an archive. To see the folders inside an archive, point at it and click the **>** button, or press `Right Arrow`. To open a folder that also holds other folders or books, use **Open this folder as a book** above its list.
  * Right-clicking an entry now offers to open it as a book or to look inside.
  * A drive with images at its top, such as a memory card, can now be opened as a book.
  * An icon in front of each name now tells folders, archives, PDF documents and EPUB files apart.
* Improved how the app tells you about a new version. (#541)
  * At startup, a notification below the toolbar now tells you about it, instead of a dialog over the book you are reading. Its buttons show the release notes or update at once.
  * RookReader installed from a deb, rpm or Arch package now tells you about new versions as well, with a button that opens the release page to download them from.
  * The release page now also has the `PKGBUILD` for Arch Linux.
  * A deb or rpm installation started from an AppImage program is no longer taken for an AppImage. Before, it offered **Update Now**.
* Improved the **History** tab. (#543)
  * Each book now shows its cover, how far you read it and when you last opened it, and its title can take two lines.
  * A book opened from the list now keeps its place in it, so that you can open one after the other without losing yours. It moves to the top when the list is shown again.
* The reader's **Pages** and **Bookmarks** tabs now show pictures of the pages of comics and PDF documents. (#545)
  * The **Pages** tab shows the pages side by side, with their number and file name. More of them fit side by side when you make the side pane wider. The sections of an EPUB novel are still listed as text.
  * In the **Bookmarks** tab each bookmark has a picture of its page.
  * While a book is opening, both tabs now show that they are loading. Before, they said that there were no pages or bookmarks.
  * After you enter one of the two tabs with `F6` while a book is still opening, or open another book while you use the tab from the keyboard, the arrow keys now work. Before, you had to enter the tab again.
* Improved the reader's top bar and page slider, and the screens without books. (#546)
  * The top bar now shows the title of the book instead of its long path. Click the title to see, copy or replace the path.
  * The buttons for the bookshelf, for two-page view and for shifting the pages of a spread have clearer icons.
  * A new button switches the loupe on and off. Before, this needed the middle mouse button or a shortcut. The loupe is now hidden while the mouse pointer is outside the page.
  * In two-page view, the number beside the slider now tells both pages, for example `2 - 3 / 10`, and the slider keeps its length while you turn pages.
  * A book that ends with two pages side by side is now shown as read to the end. Before, its progress stopped just below 100 %. A book you finished before this version is corrected when you open it at its end.
  * `Esc` now leaves the page slider after you used it with the arrow keys.
  * While no book is open, the reader now has buttons to open a file or a folder and to go to the bookshelf. They also appear when a book could not be opened; before, the reader stayed empty.
  * The bookshelf now says why it shows no books, and has a button to add books or to clear the search or the tag filter.
* The sort menu of the File Navigator is now as high as the boxes around it, and its list names the orders as the bookshelf does, for example **Date (Newest first)**. Before, it said `Date↓`, which did not tell which date comes first. (#552)
* Made several texts and controls clearer. (#554)
  * Before a book is removed, the bookshelf now says what that does. In **All Books**, the book leaves the library together with its reading position, history, bookmarks and tags; in a collection, it is only taken out of the collection. The file on your disk is never deleted. The menu and the action bar name the two actions differently as well.
  * The **Beta** mark of EPUB novels is now beside the title in the top bar. Before, it covered part of the text.
  * The list of tabs in the settings window now has icons and is aligned to the left.
  * In the **Bookmarks** tab, a bookmark no longer shows its page twice, and bookmarks in a novel no longer show a wrong page number. A renamed one shows the name of its section instead.
  * The search boxes of the **File Navigator** and **History** tabs now say what they search.
* Made books easier to find on the bookshelf. (#555)
  * The search now also finds a series by the titles of its volumes. The cover tells how many match, and opening the series shows them. Before, only the name of the series was searched.
  * The books can be sorted by **Recently read**. While this order is chosen, the next and previous book follow the names, because every book you open moves to the top.
  * A series now shows whether you are reading one of its volumes, and a bar with how much of its volumes you have read.
  * **Reading** is now in the upper left corner of the cover.
* Made the reader and the bookshelf easier to handle. (#556)
  * In full screen, a short message now says what a shortcut changed: a bookmark, the two-page spread, its pairing or the page direction. Before, you could not always tell whether the key had worked.
  * You can go to a page by its number: click the number beside the page slider, type another one and press `Enter`.
  * Right-clicking a book on the bookshelf now also offers **Open** and **Open file location**, which shows the book's file in Explorer or your file manager. A series has **Open** too.
  * While the side panel of the reader is closed, none of its tabs is highlighted any more.
* Updated the PDFium engine, which renders PDF pages, and the other libraries the app is built with. (#553)

### Fixed

* Fixed two File Navigator issues. (#522)
  * A file is highlighted as the open book only in the book's own folder. Before, a file with the same name in another folder was highlighted as well, and the list scrolled to it.
  * **Back** and **Forward** now clear the search box, as every other move to a folder does.
* Fixed three issues with opening books. (#523)
  * Pressing Enter in the reader's path box now tries a book that failed to open again.
  * The reader's and the File Navigator's path boxes and the **Home folder** setting now ask for a full path. Before, a relative path was accepted, and a book opened that way could be stored in the library a second time. `C:` now opens the top of the drive, and a path copied with quotes from Windows Explorer works.
  * The next or previous book of a book opened from the bookshelf now follows the bookshelf's current sort order, not the one it had when the book was opened.
* Fixed several issues with EPUB novels and with moving to the next or previous book. (#524)
  * The progress bar of a novel on the bookshelf now shows how much of the text you have read. For a novel you read before this version, it is empty until you open the novel again.
  * Going back to the previous book now opens a novel on its last page. Before, it opened somewhere in the middle, or showed nothing at all.
  * Passing through a novel, or a comic in two-page view, on the way to another book no longer changes the position you had stopped at.
  * Links to web pages and mail addresses in a novel now open in your browser or mail app.
* Fixed two issues with archives and covers. (#525)
  * A RAR or CBR archive with password-protected files now opens with the pages that can be read, as a ZIP archive does. Before, the protected pages failed to load one by one.
  * The cover of a book whose first image is stored turned is now upright, like the page. A cover made before this version stays as it is until you remove the book from the library and add it again, which also deletes its reading position, bookmarks and tags.
* Fixed several small issues. (#526)
  * The bookmark list no longer shows a bookmark twice, or an outdated state, when you leave a book and open it again while a bookmark is being saved, removed or renamed.
  * An error while deleting history no longer says that the history could not be loaded.
  * In an EPUB novel on a slow drive, turning over to the next chapter and then leaving the book no longer takes you back to the start of the chapter before.
* Screen readers now read the names of the buttons, input fields and page images in the reader and the side panel, and of the buttons of number fields and notifications, in the app's language. Before, many were read as internal names such as "toggle-two-paged" or in English, and four input fields had no name. (#527)
* Fixed the app not starting when the path of its data folder contains `%` followed by two hexadecimal digits, such as `%20`, or, on Linux, a `?`. (#528)
* Fixed the book restored on startup replacing a book you had opened in the meantime, when the app was slow to find the last read book. (#531)
* Fixed the right-click menu to cut, copy and paste missing in many text fields, such as the names of collections, tags, series and bookmarks. (#536)
* Fixed the bookshelf scrolling to a series in the collection you had just chosen, when that series was open before and showed no books because of the selected tag. The collection now starts at its top. (#537)
* Fixed the AppImage not starting on Ubuntu 24.04, Debian 13 and other systems older than Ubuntu 26.04. (#542)
* Fixed the reader's keys typing into a text field on Linux, when that field had the focus before a right-click menu in **History** or **Bookmarks** was opened and closed. (#543)
* Fixed bookmarks in two-page spreads and in EPUB novels. (#547)
  * In a two-page spread, the bookmark button now also shows a bookmark on the second page. Before, it looked unset, and pressing it added another bookmark. Pressing the filled button removes the bookmarks of both pages.
  * In EPUB novels, the button now also recognizes a bookmark after you change the font size or resize the window.
  * In EPUB novels, going to a bookmark on a picture in the middle of a chapter, or reopening a book there, now shows the picture. Before, you ended up at the start of the chapter or stayed where you were.
* Fixed the next and previous book not being the one shown next on the bookshelf, for a book opened from there. (#549)
  * A series now counts as one item, at its place on the bookshelf, and opens at its first volume, or at its last when you go back. Before, its volumes were mixed in among the other books one by one.
  * The tag and the search chosen on the bookshelf now count too.
  * After a restart, the restored book also goes on along the bookshelf. Before, it went on to the next file in its folder.

## [2.9.0] - 2026-12-25

### Added

* `Ctrl+Page Down` and `Ctrl+Page Up` open the next and previous book, in comics and EPUB novels alike, whatever **Auto-open adjacent book** is set to and without asking. Pressed while a book is still opening, they wait for it. The keys can be changed in **Settings → Shortcuts**. (#499)

### Changed

* Books on a hard disk open, turn pages and jump to a page faster: their pages are read from the disk one at a time while still being decoded in parallel. The **Page reader threads** setting no longer suggests fewer threads for network drives, where that slows down page decoding. (#496)
* A book in a series opens its next or previous volume in series order however it was opened, including a book restored on startup or opened from the History tab or the File Navigator. At the first or last volume of a series the reader says so, and the confirmation and the notification say when the book to open is the next or previous volume in the series. The confirmation's title now also says whether it opens the next or the previous book. (#497)
* The window no longer shows white while the app starts: it opens in the theme's background color, and so does the settings window. The book restored on startup also appears sooner. (#500)
* EPUB novels open faster, especially large ones with many illustrations: only the parts of the book being read are loaded. A spinner shows until the first page appears, and if part of a novel cannot be read while you are reading it, an error message appears and the novel reopens where you were. (#502)
* Updated the framework the app is built on. (#508)

### Fixed

* A new notification no longer waits behind an earlier one: when, for example, the next book opens while the previous book's notification is still showing, the newer notification replaces it at once. Error notifications still stay until they close. (#498)
* An EPUB novel that could not be read because its network drive was disconnected can be opened again once the drive is back, by choosing the same novel. Before, nothing happened until another book had been opened. (#505)
* Pressing the bookmark key or button twice in quick succession no longer adds a duplicate bookmark. (#504)
* Fixed the side pane changing to another tab, for example from **Bookmarks** to **History**, when **Reading history** is turned on or off in **Settings → Reader**. (#507)
* A window closed while maximized no longer opens off-screen when the monitor it was on before it was maximized is no longer connected. (#508)

## [2.8.2] - 2026-12-16

### Fixed

* Fixed pages in two-page view looking blurry when the window leaves space above and below them. (#479, #482)
* Fixed text selected in a side-pane search or path box being cleared when you dragged over it again or right-clicked it, which left nothing to copy. (#480)
* Fixed turning the spread shift off right after turning it on moving back a spread each time instead of returning to the spread you were on. (#481)
* Fixed several EPUB novel reader issues. (#483)
  * Bookmarking the first page of a newly opened EPUB now saves the exact position so it can be toggled off and jumped back to; the bookmark button stays disabled while a novel's position is not yet loaded.
  * The bundled default font (Noto Serif JP) now loads inside EPUB pages, and font family names containing quotes or backslashes are applied safely.
  * The **Toggle two-page spread** and **Shift the spread pairing** toolbar buttons are now disabled while reading an EPUB novel.
  * Closing or switching away from an EPUB while it is still opening now cleans up the viewer cleanly without teardown errors.
* Fixed several keyboard, focus, path box, page slider, and drag-and-drop issues. (#484)
  * Context menus opened with the `Menu` key or `Shift+F10` on Linux (WebKitGTK) no longer close immediately, and keyboard focus rings appear reliably after clicking inside an EPUB novel.
  * Hiding the side pane (`P`) now dismisses open tooltips immediately without losing your list scroll position, and pressing `Esc` during IME composition in the bookmark rename dialog cancels only the composition instead of closing the dialog.
  * Clicking anywhere clears the keyboard focus highlight on toolbar controls in sync with shortcuts resuming; bare `Space` / `Enter` on dropdowns and bare `Enter` on links now activate the control instead of running bound shortcuts.
  * Adjusting the page slider with arrow keys now keeps focus on the slider and steps cleanly through two-page spreads, while releasing a mouse drag still returns arrow keys to page turning.
  * Unsubmitted edits in the File Navigator and top app bar path boxes now revert when leaving via keyboard shortcuts (`F6`, `Shift+F6`, `Shift+Esc`, `Ctrl+Tab`), whitespace-only path submissions are ignored, and `Esc` now reverts or leaves the top app bar path box.
  * Dragging and dropping files while a dialog or menu is open no longer triggers the drop overlay or opens books behind it, and leaving the File Navigator mid-folder-move no longer pulls focus back.
* Fixed several state issues when opening books or moving through book history. (#485)
  * A book that failed to open can now be retried directly from the File Navigator, History, Bookshelf, or drag-and-drop without duplicating its history entry, and a slow earlier open of the same book no longer overwrites a newer one.
  * Opening another book while a slow book is still loading no longer rewinds the File Navigator back to the older book's folder when the earlier load finishes.
  * Opening another book or going back/forward in book history while an adjacent-book open is still loading now restores that book's saved page instead of jumping to the first or last page.
* Fixed deleting the currently open book from the bookshelf leaving its stale bookmarks, "Go to reading book" button, and failed progress/bookmark writes behind; you can keep reading the open file without saving progress or bookmarks, and reopen it to register it again. (#486)
* Fixed clearing all reading history or turning off reading-history recording from the Settings window allowing a recent page turn in the main window to reappear in History moments later. (#487)
* Fixed page loading and rendering cache consistency issues. (#488)
  * The loading indicator now stays visible while full-resolution pages are still loading even if thumbnail previews fail or return empty.
  * Changing image rendering settings (such as resampling method, maximum image height, or PDF render resolution) no longer leaves stale cached or preloaded pages from the previous setting behind.
* Fixed inconsistent wording in the Japanese interface, such as bookmarks being called both "しおり" and "ブックマーク". (#489)

### Security

* Updated the dependencies to versions with security fixes, including the bundled SQLite database engine, and updated the PDFium engine that renders PDF pages. (#490)

## [2.8.1] - 2026-12-16 [YANKED]

## [2.8.0] - 2026-12-11

### Added

* **Clear all history** in the History panel and in **Settings → Reader** removes every entry at once, after a confirmation. (#409)
  * This also resets the saved reading positions and the progress on bookshelf covers; books, bookmarks, collections, tags and series are kept.
* The window title shows the name of the open book, so the taskbar and the window switcher tell which book is being read. (#410)
* More of the reader can be used from the keyboard, and the mouse back / forward buttons go back and forward through the books you opened, like the toolbar's buttons. (#411, #465)
  * `Space`, `Page Down` and `Down Arrow` turn to the next page, and `Shift+Space`, `Page Up` and `Up Arrow` to the previous page. `Home` / `End` jump to the first / last page of the book.
  * `S` toggles the two-page spread, `Shift+S` shifts the spread pairing, `D` switches the page direction (comics), `B` adds or removes a bookmark and `P` shows or hides the side pane.
  * After clicking or right-clicking a row or a tab in the side pane, the keys go on turning pages instead of acting on that row.
  * On a button reached with the keyboard, such as one in the toolbar, `Space` presses the button; after a click on a button it still turns the page.
  * Keys no longer turn the page while a menu is open, or when pressed with `Ctrl`, `Alt` or `Meta`.
* The side pane can be used from the keyboard. (#413, #463)
  * `F6` moves from the reader to the side pane, showing it if it is hidden, and `F6` or `Esc` moves back. `Ctrl+Tab` / `Ctrl+Shift+Tab` switch to the next / previous panel.
  * In the File Navigator, Pages, Bookmarks and History lists, the arrow keys, `Home` / `End` and `Page Up` / `Page Down` move through the entries, and `Enter` opens the selected one and returns to the reader. In the File Navigator, `Right Arrow` enters a folder or an archive and `Left Arrow` goes up to the parent folder.
  * In the search and path boxes, `Esc` first clears the text or undoes the edit, then returns to the reader.
  * After clicking a button in the side pane, such as the File Navigator's **Up one level** or the sort order, the keys go on turning pages.
* The side pane's menus and tooltips can be used from the keyboard. (#415, #454)
  * In History and Bookmarks, the `Menu` key or `Shift+F10` opens the entry's right-click menu next to it. After you choose an item with the keyboard or close the menu with `Esc` or `Tab`, you are back in the list; **Open** and **Jump** return to the reader.
  * In the bookmark **Rename** dialog, `Enter` confirms the name. Used from the keyboard, the dialog brings you back to the bookmark.
  * In the File Navigator, Pages and History, the highlighted entry shows the same tooltip as when you point at it.
* While no book is open, the reading area tells you how to open one and lists the supported formats, instead of staying blank. (#417)
* Files and folders dropped on the bookshelf are added to the collection shown. (#418)
  * While you drag, the window shows what a drop will do: open the book in the reader, or add the books to the collection it names.
  * While a series is open, dropped books are also added to that series.
  * After books are added, from the bookshelf or the **Add books** dialog, a notification tells how many were added and why any could not be.
* A left-click can turn pages towards the side of the page you click. Choose **Click to turn pages → By side of the page** in **Settings → Reader**; the default is unchanged. (#419, #469)
  * In EPUB books, clicks on the margins around the text turn pages too.
* The bookshelf can be used from the keyboard to pick another book. (#458)
  * `L` switches between the reader and the bookshelf. Back on the bookshelf, the book you left is focused, or the book you are reading if it changed.
  * The arrow keys, `Home` / `End` and `Page Up` / `Page Down` move through the books, `Enter` opens the focused book or series, and `Space` selects it. `Esc` clears the selection, then leaves a series; `Backspace`, `Alt+Left` and `Alt+Up` leave a series.
  * `F6` moves between the left pane, the top bar and the books, and `Ctrl+F` goes to the search box.
  * The focused book is marked with a ring that stays visible on selected books and on the book being read.
* **Go to reading book** on the bookshelf (or `R`) takes you to the book you are reading, opening its series or switching to All Books when needed. (#459)
* The bookshelf can be organized from the keyboard. (#461)
  * `Shift` with the arrow keys, `Home` / `End` or `Page Up` / `Page Down` extends the selection, and moving back shrinks it. `Ctrl+A` selects every book shown.
  * `Delete` asks to remove the selected books or the focused book, and on a series asks to ungroup it. The `Menu` key and `Shift+F10` open the menu of the focused book or series.
  * `F6` also reaches the selection's action bar. In the left pane, the arrow keys move through the collections and tags, `Enter` or `Space` chooses one, and the `Menu` key offers **Delete**.
  * After a menu or a dialog closes, the focus is back on the book it came from.
  * Cancelling a dialog keeps the selection, also with the mouse; only a completed action clears it.
  * In the side pane, holding `Enter` opens the row once.
* The bookshelf's dialogs can be used from the keyboard. (#462)
  * Series, collection icons and tag colors are chosen with the arrow keys, and each choice is read out by screen readers.
  * `Enter` creates a collection, tag or series from its name field; `Esc` in the new series field cancels only the new series.
  * Books in a series can be reordered from the keyboard, and `Esc` during a move cancels only the move.
* The settings window can be used from the keyboard. (#463, #464)
  * `Ctrl+,` opens it from the reader or the bookshelf, or brings it to the front; it opens with the focus on the selected tab, highlighted when opened from the keyboard.
  * `Ctrl+Tab` / `Ctrl+Shift+Tab` switch tabs, and the arrow keys in the tab list show the tab they move to.
  * `Esc` or `Ctrl+W` closes the window. `Esc` first closes an open drop-down, and saves a box you changed before closing on the next press.
  * Screen readers announce which tab each settings page belongs to.
* Keyboard shortcuts can be changed in the new **Shortcuts** tab of the settings window. (#467, #468, #469)
  * Each command of the reader, the side pane, the bookshelf and the settings window can have several keys, and the reader's and the shared commands can also use the middle, back and forward mouse buttons. Add them by pressing them; remove them, and reset them per command or all at once.
  * A key already used elsewhere is shown with its command and can be moved.
  * The loupe's toggle key moved from **Settings → Reader** to this tab, and your choice is carried over.
  * `F6` / `Shift+F6` now move between areas in the reader, the side pane and the bookshelf alike.
  * New commands for the File Navigator, with no key by default: parent folder, home, back, forward, refresh and go to the path box.
  * The tooltips of the buttons in the top app bar, the File Navigator and the bookshelf show the shortcut of their command, and follow your changes.
  * Left and right clicks in the reading area can be changed too, with modifier keys and an optional left or right half; **Click to turn pages** sets them.
  * The `Menu` key and `Shift+F10` no longer turn back a page.

### Changed

* A book opened for the first time with the two-page spread off shows its page right away, instead of after a wait of up to a second. (#423)
  * Switching to another new book no longer skips its wait when the last one's measurement had not finished.
* Opening a file from the File Navigator and the font lists in Settings respond faster. (#424)
  * A PDF or EPUB opens on the first click, without a short wait.
  * The font lists appear at once after the first time, and listing the fonts no longer holds up the rest of the app.
* PDF pages appear sooner, and turning a page no longer waits for another page to finish. Pages are sharper, without JPEG artifacts. (#425)
* While covers of PDF books are made for the bookshelf, the PDF being read waits for less time. Very wide PDF pages get their previews and covers sooner. (#426)
* Dragging the page slider or holding down an arrow key shows the page you stop on without first reading every page passed on the way. (#427)
* Turning a page in a PDF while the next pages are still being loaded in the background shows it sooner. (#428)
* Going back to the reader from the bookshelf shows the page you were reading at once, instead of loading it again. Turning the loupe on or off while the pages are reloading after a resize no longer shows a broken page. (#430)
* Opening another book, or reading on into the next one, shows its first page sooner. Changing the reading direction no longer interrupts the pages being loaded. (#431)
* Turning to the next page of a comic shows it sooner: the next pages are loaded ahead while you read. (#432)
* A ZIP comic with many pages opens sooner, especially from a network drive. (#433)
* Opening or closing the side pane shows the pages at once instead of loading them again, and pages appear sooner after resizing the window. (#434)
* The loupe follows the mouse smoothly and shows sharp pages at every zoom level, without moiré at low zoom. On Linux it no longer leaves a blurry area after the page loads. (#435)
* The File Navigator opens folders with many files much sooner, especially on network drives, and switching back to it from another side-pane tab shows the folder right away instead of loading it again. (#437)
* Books opened for the first time show their first page sooner while their bookshelf cover is generated in the background, and adding books to the bookshelf saves covers faster. (#438)
* Adding, deleting, or changing tags, collections, or series for many books at once finishes faster without repeatedly reloading the bookshelf. Opening the **Set Tags** and **Set collections** dialogs on multiple books also responds sooner. (#441)
* Saving reading progress, reordering large series, and updating collections or tags in the library now finish faster. (#442)
* Opening a book no longer reloads the whole bookshelf and reading history, and the last book is restored at startup without loading the whole history first. (#443)
* A book on a network drive shows its first page sooner: the pages around it are read ahead once that page is on screen, instead of alongside it. (#444)
* Scrolling the File Navigator, history and page lists in the side pane is smoother, and a menu opened with the context-menu key no longer opens on a row the reader has already left. (#447)
* Moving through the bookshelf with the arrow keys and selecting books respond faster. Choosing the collection that is already shown now also clears the selection. (#448)
* Turning pages takes less work: the reader no longer redraws its toolbar, side tabs or File Navigator for every page, so holding down a key or spinning the wheel turns pages more smoothly. (#450)
* Switching to the bookshelf shows it in place at once, without a late jump to the book you are reading, and reading no longer keeps the hidden bookshelf busy. (#452)
* With the Pages tab open, turning a page redraws only the pages it selects and deselects, and the tab shows the current page as soon as it opens, without a late jump. (#453)
* The Files and History tabs show the open book as soon as they open, without a late jump, and moving between folders with the arrow keys shows the folder at the row the keys land on. (#455)

### Fixed

* Fixed the bookshelf briefly flashing books in a single column the first time it is opened from the reader. (#440)
* Fixed the loading spinner covering a cover or other single page already shown in spread view, and such a page waiting for the page after it to load before it appeared. (#445)
* Fixed a bookshelf card staying on the placeholder cover after a failed load, even once it showed another book or the book got a new cover. (#446)
* Fixed cleared reading history coming back, a book reopening at an earlier page, the bookshelf briefly showing an earlier page, and closing the window losing the last page, when any of these happened right after turning a page. (#451)
* Fixed the item reached with the keyboard not being highlighted on Linux once the mouse had been clicked in the window, in both the main window and the settings window. (#464)
* Fixed the loupe, when switched on with a keyboard key, appearing where the mouse was the last time the loupe was on, or at the top-left corner, instead of under the mouse. (#466)
* Fixed browser shortcuts such as `F5` (reload), `Ctrl+P` (print) and `Shift+Esc` (the browser's task manager) working inside the app on Windows. (#470)
* Fixed a tooltip staying on screen after switching between the reader and the bookshelf, until the mouse moved. (#472)
* Fixed two bookshelf display problems. (#473)
  * A series card showed an unnumbered volume on top of its stack instead of the first volume.
  * In Japanese, the dialog for deleting a single book asked about "1 冊" instead of just asking for confirmation.
* Fixed a number field in the settings staying empty after it was cleared, instead of showing the default value it saved. (#474)

## [2.7.1] - 2026-11-16

### Changed

* The settings file is now read only when RookReader starts. Edit it while the app is closed; a change made while it is running is overwritten by the next setting you change. If the file cannot be read at start-up, RookReader runs on the default settings with reading history off and tells you so. (#391, #398)
* Notifications that appear close together are now shown one after another, instead of the newest replacing the others; an error no longer waits behind messages such as "Opening next book". (#397)

### Fixed

* Fixed books opened while **Reading history** is off appearing in the history once it is turned back on. (#390)
* Fixed no error message being shown when a bookmark could not be loaded, added, renamed or removed, or a series order could not be saved. (#393)
* Fixed a series created just after a book being listed before that book when sorting by date, and books and series with the same name or creation time not keeping a fixed order. (#399)
* Fixed the error shown when an opened book could not be saved saying that the reading history could not be recorded, even while **Reading history** is off, and a History row's open menu acting on a different book with the same name after the list refreshed. (#400)
* Fixed the window freezing for a moment when the File Navigator opened a folder with many files while **Watch folders and files for changes** is on. (#404)
* Fixed the File Navigator's list being replaced by the loading indicator, and in large folders not updating until the changes stopped, while files in the folder kept changing with **Watch folders and files for changes** on. (#405)
* Fixed the File Navigator's list scrolling back to the open book whenever files were added to or removed from the folder while **Watch folders and files for changes** is on. (#406)

## [2.7.0] - 2026-11-02

### Added

* **Set tags** and **Set collections** can create a new tag or collection without leaving the dialog. (#376)
  * The new tag or collection is checked, so pressing **OK** adds it to every selected book.

### Changed

* The collection dialog now works like the tag dialog and is renamed **Set collections**. (#375)
  * The collections a book is already in are checked; unchecking one takes the book out of it.
  * With several books selected, a collection that only some of them are in is shown as partly checked and left as it is on each book.
* Clearing **PDF rendering height (px)** now restores its default, like the other number settings. (#384)
* Updated the dependencies, including the bundled PDFium engine that renders PDF pages. (#386)

### Fixed

* Fixed the window size not being restored on Linux; the windows no longer grow on every launch either. (#373)

## [2.6.1] - 2026-10-24

### Changed

* Updated the dependencies. (#369)

### Fixed

* Fixed the bundled third-party licenses missing some notices. (#359)
  * The licenses of the RAR extraction code, the Noto Serif JP font and, on Windows, the WebView2 loader are now included.
  * Components that the app does not include are no longer listed.
* Fixed several reader issues. (#363, #368)
  * The bookmark button no longer removes another book's bookmark or adds duplicates.
  * A slow folder no longer shows its contents under another folder or gets listed twice.
  * A book opened from the bookshelf no longer keeps using the bookshelf for "next book" after another path is opened.
  * Switching novels quickly no longer applies the previous novel's page direction.
  * Each notch of the mouse wheel turns one page, even when you spin it quickly, and a touchpad turns one page for each notch's worth of scrolling instead of one for every small movement.
  * A scroll that reaches the first or last page stops there; scroll again after a short pause to go on to the adjacent book.
  * Choosing the current chapter no longer loses the exact position.
  * Keys, clicks and the wheel on a dialog no longer turn pages behind it.
* Fixed several bookshelf issues. (#364)
  * Setting tags on several books no longer removes their other tags.
  * Confirming Set series no longer removes the book from its series.
  * Editing a series' order inside a collection no longer gives volumes duplicate numbers.
  * Re-adding a book to its own series no longer moves it to the end.
  * Selection now clears when you switch collection, tag, series or search, and a click no longer opens a book while others are selected.
  * The bookshelf keeps its scroll position while it refreshes, and keyboard focus scrolls the grid.
  * The volume being dragged is highlighted.
  * The reading history refreshes when recording is turned back on.
* Fixed all settings being lost without a trace when the settings file was damaged, for example by a typo or a power loss. The damaged file is now kept as rook-reader_settings.json.broken. (#365)
* Fixed several issues with opening and showing books. (#366)
  * PDF previews no longer stop for the rest of a book.
  * Folders without pages are no longer added to the bookshelf as empty books.
  * ZIP files with an encrypted or damaged file inside now open.
  * EPUB comics with non-English image names now show their pages in order.
  * Very large or very wide pages now show.
  * A book opened while settings change now uses the current settings.
* Fixed a slowdown with large libraries and several settings and update dialog issues. (#367)
  * Actions are no longer prepared for the log at the default log level, which slowed the app down with large libraries.
  * Links in the update dialog now open in the browser instead of inside the app window with no way back.
  * The update dialog now opens in only one window.
  * Settings that fail to save in the main window now show a message.
  * The Settings button now brings a minimised settings window back.
  * Clearing the loupe radius now saves the default 200 instead of 150.

### Security

* Scripts inside EPUB files no longer run, so an EPUB cannot access your files or the app. (#361)
* As an extra safeguard against malicious books, the app window can no longer read arbitrary files on your computer; EPUB files are now read by the app itself. (#362)

## [2.6.0] - 2026-09-27

### Added

* AVIF pages are now supported in archives, folders and EPUBs. (#329)
  * Animated AVIF is not supported yet.

### Changed

* Changes in the bookshelf view now refresh only the list that changed. Creating or deleting a bookshelf, tag or series, or opening a book, no longer reloads every list. (#337)
* Bookshelf covers are sharper, so they no longer look coarse at the Large grid size. Covers made by earlier versions are replaced the next time each book is opened. (#342)
* While a series is open on the bookshelf, the breadcrumb (Bookshelf › series name) now appears below the search box next to Edit Series Order, and long series names use the full width of that row before being shortened. (#352)
* Opening the bookshelf now shows the book you are reading even when it belongs to a series: the bookshelf opens that series, or closes a series left open when the book is not in one. (#354)

### Fixed

* Fixed moiré on screentoned pages by rendering pages at the displayed size instead of letting the browser shrink them. (#324)
  * The loupe now magnifies the full-size page.
  * Resized pages are no longer re-compressed as JPEG, which uses more memory. Lower the image cache size in Settings → Rendering & Performance if needed.
  * The default resizing method for new installs is now Lanczos3. Existing settings are unchanged.
* Fixed the bookshelf search box not opening the right-click menu, so text can be cut, copied, and pasted there like in the reader's path box. (#325)
* Fixed pages larger than the reader area losing their animation, EXIF orientation and colour profile when shrunk. (#328)
  * Animated GIF, APNG and WebP pages are no longer resized, so every frame plays.
  * Photos stored on their side are now shown upright, and a page with an embedded ICC profile keeps its colours.
* Fixed a book opened while the window was being resized showing its pages at the previous window size until the next resize. (#331)
* Fixed a page that failed while being loaded in the background showing a generic error instead of the reason, and a page interrupted by switching books being reported as a failure. (#332)
* Fixed the app pausing every other action while a folder on slow storage (a NAS, a sleeping disk) was being listed. (#333)
* Deleting a book from the library now also deletes its thumbnail image. (#335)
* Fixed the next page of the PDF being read taking longer to appear right after that PDF was added to a bookshelf. (#336)
* Fixed several reader and library issues. (#339)
  * Arrow keys and the loupe key no longer act on the reader while the bookshelf is shown or while typing in a text field.
  * The last page turned is now saved when the app is closed right after turning it.
  * Changing the maximum image height or the resizing method now applies to the book that is open; the PDF rendering height and page reader threads settings say they apply to the next book opened.
  * A RAR or EPUB page larger than 1 GiB is refused instead of being loaded into memory.
  * Thumbnails are written atomically, so an interrupted write can no longer leave a broken thumbnail behind.
  * Photos stored on their side are now measured upright, so they pair into spreads as they are shown.
  * Symbolic links to folders and books now appear in the file navigator.
  * Two changes to the library at the same time now wait for each other instead of one failing.
* Fixed the bookshelf showing an empty page when you switch to a collection that doesn't contain the series you had open. Choosing a collection, or deleting the one you are in, now closes the series and returns to the top of the bookshelf. (#355)
* Fixed the database's `-wal` and `-shm` files being left in the data folder after quitting. RookReader now closes its database on exit, so only `rook-reader.db` remains. (#358)

## [2.5.0] - 2026-09-06

### Added

* The page direction is now remembered per book. (#317)
  * A new "Default page direction" setting decides which way a book turns pages the first time you open it.
  * Changing the direction in the reader now applies to that book alone, instead of switching every book in the library.

### Changed

* Made pages load faster and page turns feel immediate. (#315)
  * A page turn no longer stalls while other pages are loading in the background, and reading forward through a solid RAR no longer slows down the further in you get.
  * A book opens at the page you left off, and opening it again no longer re-reads the whole book to work out its two-page spreads.
  * PDFs no longer freeze the app when opened while the bookshelf is still loading covers.
  * Adding a book to a bookshelf no longer interrupts the book you are reading, and a page that cannot be read now reports an error instead of loading forever.
  * A new "Page reader threads" setting helps books on a network drive, where reading fewer pages at once is often faster.
* Updated the project's dependencies, including the bundled PDFium engine that renders PDF pages. (#321)

### Fixed

* Fixed the Pages list in the side pane highlighting the current page in a different color from the History and File Navigator lists instead of following the app theme. (#316)
* Fixed error messages that gave the wrong reason, or no reason at all. (#318)
  * A book whose file has been moved or deleted now reports that it could not be found, instead of claiming the format is not supported. Folder names containing a dot, such as "Dr.STONE 01" or "Vol.1", were affected in particular.
  * Bookshelf, tag, series, history and settings errors now say why the operation failed, instead of only saying that it did.
  * A book that opened successfully is no longer closed with "Failed to open book." when only saving it to the reading history failed.
* Fixed a page that fails to load leaving the reader with no explanation. (#319)
  * A page that cannot be read now says why on the page itself, instead of leaving the previous page on screen as though the page turn had not registered.
  * A novel whose file has been moved, deleted, or cannot be read now says so, instead of showing an empty white page.
* Fixed the Arch Linux package failing to install, so `makepkg -si` works again. (#320)
  * Only `PKGBUILD` has to be downloaded now. `RookReader.install` is no longer needed.

## [2.4.0] - 2026-08-30

### Added

* Added support for CBZ and CBR comic archives, which open as ZIP and RAR respectively. (#293)
* Added bookmarks: save any number of positions in a book with one click from the reader toolbar, then jump back to them, rename them, or remove them from the new Bookmarks tab in the side pane. Works for both comics and EPUB novels, where a bookmark returns you to the exact position. (#298)
* Added folder support inside ZIP and RAR archives, so each folder can be read as its own book. (#301)
  * Each folder inside an archive is now a book of its own, and opening an archive shows only the pages sitting directly inside it. Archives without folders are unaffected.
  * Double-click an archive in the File Navigator to step into it like a folder. Back, Forward, Up and the path box all work across the archive boundary, and next/previous book follows the archive's folders too.
  * A new reader setting, "Open the folder inside an archive automatically" (on by default), opens the single folder an archive wraps its pages in, following nested single folders all the way down.
  * A folder or archive with no readable pages is no longer recorded as an empty book. It reports "The book contains no readable pages." and the File Navigator moves into it, so you can pick a folder inside.
  * Bookmarks and reading positions are stored as page numbers, so any saved before this release may land on a different page in an archive that is now split into several books.

### Changed

* Switched Material UI icon imports to per-icon paths so only the icons actually used are pre-bundled. This fixes the development server failing to start and makes it start noticeably faster. (#296)
* EPUB novels now reopen at the exact last reading position instead of losing it when closed. (#297)
* Improved how two-page spread mode decides which pages share a screen. (#300)
  * The pairing is now worked out from where each page falls in the printed book, so it no longer depends on whether you reached a page by turning, by dragging the slider, from the page list, or from a bookmark.
  * Books containing a double-page illustration now work out on their own whether the archive starts with the cover, and pair every page correctly without being told.
  * For books that offer no such clue, a new toolbar button shifts the pairing by one page and resets it again. The shift is remembered the next time you open the book.
* The page list in the side pane now highlights both pages shown in two-page spread mode, instead of only the first one. (#302)
* Reviewed the whole UI for consistency in wording, tooltips, and icons. (#305)
* Bookshelf titles that scroll no longer stutter on Linux (WebKitGTK). (#306)
  * The scroll is driven by the Web Animations API instead of a CSS animation. Every distinct title width used to need its own `@keyframes` rule, and inserting those rules made WebKitGTK re-resolve styles across the whole document each time cards scrolled into view.
  * A scrolling title is promoted to its own compositing layer, so its glyphs are no longer re-rasterised on every frame.
  * Titles are measured after paint rather than during commit, and a resize reporting an unchanged width no longer re-renders the card or restarts its animation.
  * Every card shares one ResizeObserver and one `prefers-reduced-motion` listener, instead of registering a pair per card.
* EPUB novels now turn pages in the direction the book itself states, instead of following the comic reading direction. (#311)
  * The direction comes from the page progression direction the book declares, or, for a book that declares none, from the writing mode of its body text: vertically written books turn right to left, horizontally written ones left to right.
  * The direction button in the toolbar is disabled while a novel is open and shows the direction the book turns in. The page slider follows it too, and comics are unchanged.
* Updated the project's dependencies and cleared every outstanding `npm audit` advisory. (#312)

### Fixed

* Fixed two-page spread mode pairing pages differently when you turn back. Going back through a book — or turning pages after jumping with the slider, a bookmark, or a restored reading position — now keeps every spread paired exactly as it was on the way forward, so a page no longer appears twice or alongside the wrong one. (#299)
* Fixed windows growing a few pixels on every launch on Linux under Wayland; the window size is no longer restored on Linux, so the main window and the settings window open at their default size. The window position, the maximized state, and full screen are still restored. (#303)

## [2.3.1] - 2026-07-07

### Changed

* Overhauled how application settings are saved and validated, for clearer and more reliable settings. (#260)
  * Setting values are now reliably checked against valid ranges — out-of-range or malformed values are corrected or rejected instead of being applied.
  * Errors now explain exactly what is wrong (out of range, or a whole number is required) and show the valid range right below the field, replacing the previous generic "failed to save" message.
* Improved the internal handling of saving and loading settings for slightly faster, more efficient settings access. (#261)
* Tidied up internal code and made tag and series updates more efficient, and fixed a small missing margin in the update progress dialog. (#279)
* Improved performance while reading: turning pages no longer reloads the whole library. (#283)
* Made the frontend error codes generate from the Rust backend so they stay automatically in sync. (#287)

### Fixed

* Fixed an issue where, with automatic folder-change watching enabled, quickly switching folders could leave outdated watchers running in the background — wasting resources and occasionally triggering unexpected file list refreshes. (#262)
* Fixed several library and settings data-integrity issues. (#264)
  * A book's page count and title are now updated when its files change on disk (for example, pages added to a folder), so newly added pages are no longer unreachable.
  * A single invalid value in the settings file no longer resets every setting to its default — only the affected setting is restored and the rest are kept.
  * Applying tags to a book no longer fails when the same tag is selected more than once.
  * Some fixed-layout EPUBs with images that share a file name across different folders no longer display pages in the wrong order.
* Fixed an issue where resizing a tall image with transparency (such as a transparent PNG) filled the transparent areas with a solid background; transparency is now preserved. (#265)
* Fixed several reader and bookshelf issues. (#266)
  * A book could open to a blank page if some pages had been removed since you last read it; it now opens to the last available page.
  * Closing the update dialog at certain moments could rarely block all later update checks until the app was restarted.
  * Opening the bookshelf while it was still loading could fail to scroll to the book you were reading; it now scrolls there once the list has finished loading.
* Sorting the bookshelf by date ordered standalone books by registration order instead of their real date; books and series now interleave by actual date. (#267)
* Fixed an issue where the empty space on the left side of the bookshelf grid could not be scrolled; scrolling now works across the whole area. (#268)
* Fixed several reader, bookshelf, and file-handling issues. (#269)
  * Opening a book that fails to load no longer keeps showing the previously opened book's pages.
  * A folder containing an unreadable item (such as a broken shortcut) no longer appears empty; the remaining items are still listed.
  * Comic archives (ZIP) containing two images with the same name no longer show one page twice while hiding another.
  * A malformed comic archive (ZIP) reporting a misleading size could crash the app when opening a page; such archives are now handled safely.
  * Opening a large book no longer briefly blocks other actions, such as loading images.
  * SVG files were listed as readable pages but always failed to display; they are no longer shown as pages.
  * Applying tags to a book no longer fails if one of the selected tags was deleted in the meantime.
  * Closed a path-traversal issue where a crafted file name inside an opened folder could read a file outside it.
* Fixed several reader navigation issues. (#270)
  * In two-page (spread) view, paging forward right after the layout changed could advance by the wrong amount, skipping or repeating a page; forward paging now follows the current page's layout.
  * In two-page view, paging backward through a mix of single and double-page spreads could land in the middle of a spread; it now returns to the correct page.
  * In two-page view, when the second page of a spread failed to load, the viewer could be left blank or stuck on the previous page; it now falls back to showing the available page.
  * Double-clicking a file in the file navigator did nothing; it now opens the file.
  * Re-selecting the book you were already viewing could carry a pending "open to the first/last page" action over into a later, unrelated book.
* Fixed several bookshelf issues. (#271)
  * In the bookshelf, pressing Enter or Space right after a search shortened the list could crash the grid; it no longer does.
  * When entering the bookshelf, the automatic scroll to the book you were reading could occasionally settle on the wrong row before the grid was measured; it now waits until the width is known.
  * Reordering the books within a series was not reflected on the bookshelf right away (the series cover stack and the in-series order); the new order now appears immediately.
  * A book you had read only the first page of showed 0% progress instead of its actual reading progress; the progress bar now reflects it.
* Fixed several settings and layout issues. (#272)
  * Clearing the PDF rendering resolution field no longer commits an invalid value that always failed validation; the current value is kept instead.
  * When a saved side-pane tab no longer exists, resetting it to the first tab no longer repeatedly re-saved the settings.
  * Turning off "record reading history" right after changing the page no longer records that last page; the setting is now re-checked just before the delayed write.
  * Resizing a pane and then immediately switching views or closing no longer discarded the final size; the latest pane size is now saved.
* Sorting the file browser by date could be wrong in regions whose date format is not month-first; date sorting is now correct regardless of your system's locale. (#273)
* When a setting was changed in another window (or rejected while saving), some toggles and dropdowns in the open Settings window kept showing the old value; they now always reflect the saved setting. (#274)
* In some EPUBs, a single unreadable chapter could push the rest of the book's pages out of reading order; the remaining pages now stay correctly ordered. (#275)
* Opening a book could be reported as a failure when its background page preloading failed, even though the book had opened fine; preloading is now best-effort and no longer fails the open. (#276)
* In the file navigator, quickly single-clicking two different rows no longer misfires as a double-click on the second row (opening a file or entering a folder); each row is just selected. (#277)
* A failed settings save now shows a clear "Failed to save settings." message instead of wrongly asking you to check your input, and an input-validation failure shows the right guidance instead of a generic error. (#278)
* Moving a book from one series into another could leave it out of order in its new series; books moved between series are now placed correctly at the end. (#280)
* Fixed several comic, PDF, and EPUB handling issues. (#281)
  * Some fixed-layout EPUBs displayed their pages out of reading order; pages now follow the book's spine order.
  * Opening a folder that contained a file with an unusual (non-Unicode) name could fail entirely; the unreadable file is now skipped and the remaining pages open.
  * Some RAR archives showed a page twice while hiding another; duplicate entries are now handled correctly.
  * PDF thumbnails could be oversized or blurry; they now match the thumbnail size used for other formats.
  * Hardened comic archive (ZIP) handling against malformed "zip bomb" files that could otherwise exhaust memory.
  * Opening a large book on slow storage no longer briefly freezes the rest of the app.
  * Quickly switching between books could momentarily show a page from the previous book; such stale page requests are now rejected.
* Application settings are no longer reset to defaults when the settings file is temporarily locked or unreadable (for example, by antivirus or a backup tool); the app runs with the current values and leaves the file intact. (#282)
* Fixed the last page position sometimes being lost when quickly switching between books; the previous book's final position is now saved before switching. (#283)
* Fixed several reader issues. (#284)
  * Opening a second book while the first was still loading could show the wrong book and save reading progress against it; the newer book now always wins.
  * In two-page view, paging forward before the page's layout was known could permanently skip a page; it now advances one page in that case.
  * Dragging in the same file again after opening another book did nothing; it now reopens the file.
  * Long reading sessions no longer keep every visited page in memory, reducing reader memory use.
* Fixed several bookshelf issues. (#285)
  * Quickly switching between bookshelves could briefly snap back to the previous shelf's books; the latest selection now always wins.
  * The set-tags, set-series, and add-to-bookshelf dialogs could fail silently; they now show an error, refresh to reflect any partial changes, and stay open for retry.
  * Opening the tag dialog for one book right after another could show or save the wrong book's tags; it now always reflects the current book.
  * A book could occasionally fail to open on a plain click; clicking now opens reliably.
* Fixed EPUB archive and rendering thread-pool errors showing a generic message instead of a specific one. (#286)

## [2.3.0] - 2026-06-14

### Added

* Added an option to automatically open the next or previous book when paging past the last or first page, with a choice of Off / Ask before opening / Auto-open in Reader settings. (#254)

### Changed

* Optimized background page preloading. (#247)
* Improved internal state management for better stability and maintainability. (#248)
* Optimized memory usage and improve comic (ZIP/RAR) thumbnail loading speed through a unified image/container processing pipeline. (#249)
* Improved page loading speed, reduce memory usage, and optimize bookshelf rendering performance. (#250)
* Improved internal code structure for reading progress tracking to enhance maintainability. (#251)
* Cleaned up internal code types and file structures to improve application stability and maintainability. (#252)
* Improved internal error reporting and fixed a minor memory leak in the reader to enhance stability and maintainability. (#255)

### Fixed

* Fixed an issue where the "Edit Series Order" dialog would become unnaturally narrow when books in the series had short titles. (#245)
* Fixed an issue where the "Set Series" and "Set Tags" dialogs would unexpectedly close after creating a new series or tag. (#246)

## [2.2.1] - 2026-06-01

### Changed

* Refactored the system-wide architecture to Domain-Driven Design (DDD) with Zod-backed type safety to improve maintainability. (#235)
* Implemented real-time synchronization to instantly reflect reading progress and collection changes across all windows. (#236)
* Optimized EPUB loading to make opening files smoother and more reliable. (#237)

### Fixed

* Fixed an issue where certain app settings (startup update checks, image resizing method, and PDF rendering quality) were not saved or applied correctly. (#234)
* Fixed an issue where keyboard page navigation would get stuck moving one page at a time after using the page progress slider. (#238)
* Fixed an issue where the bookshelf scroll position would unexpectedly reset or jump when typing in the search bar, resizing the window, or when collection data updated in the background. (#239)

## [2.2.0] - 2026-05-19

### Added

* Added image cache and page preloading settings to optimize reading performance. (#216)
* Added search and filtering capabilities to font settings for quicker selection. (#219)
* Added manual drag-and-drop sorting for books within a series. (#226, #229)
* Added highlighting and auto-scroll for the currently reading book in the bookshelf. (#231)

### Changed

* Optimized thumbnail generation by skipping container parsing and image extraction if the thumbnail already exists, significantly improving performance. (#214)
* Improved the settings screen layout by consolidating options into a more intuitive tab structure. (#217)
* Persist side pane visibility and active tab across sessions in application settings. (#223)
* Refined search behavior to better support grouped series and automatically reset filters when entering series view. (#227)
* Optimized book opening and background image processing for a faster, smoother reading experience. (#228)

### Fixed

* Fixed an issue where the bookshelf's virtual scroll rendered all items at once. (#215)
* Fixed an issue where the startup screen setting was not applied correctly on launch. (#220)
* Fixed an issue where the manual theme setting was ignored in favor of the system theme. (#221)
* Fixed an issue where the side pane width was reset on the next launch if the app was closed while the pane was hidden. (#224)

## [2.1.1] - 2026-05-07

### Fixed

* Fixed an issue where files with Shift-JIS encoded names in ZIP archives could not be read. (#211)

## [2.1.0] - 2026-05-07

### Added

* Added a customizable Loupe (magnifier) feature to the comic reader, which can be toggled via keyboard or mouse shortcuts (#194)
* Added multi-select functionality (Ctrl/Cmd+click, Shift+click) to the bookshelf grid, allowing users to apply bulk actions (set tags, add to collections, remove from bookshelf) to multiple books at once (#195)
* Added a setting to toggle automatic scrolling for bookshelf titles to help improve performance (#196)
* Added series grouping and drill-down navigation in the bookshelf view (#200)

### Changed

* Faster file loading and smoother page-turning for an improved reading experience (#193)
* Significantly improved image resizing and thumbnail generation speeds by leveraging CPU SIMD instructions and multi-threading (#199)
* Improve UI responsiveness by lowering the priority of background image loading threads (#204)
* Improved comic reader UX by displaying a clear loading indicator when pages take longer to load (#206)

### Fixed

* Improved image resizing performance and fixed dark halos on transparent images (#201)
* Limit image loading to a single thread for PDF containers to prevent efficiency issues (#203)

## [2.0.3] - 2026-04-24

### Changed

* Optimize Bookshelf view rendering performance (#178)
* Improved rendering performance by memoizing Redux selectors (`useAppSelector`) with `createSelector`, preventing unnecessary component updates (#186)
* Extracted the logic for managing left pane sizes into a reusable `usePaneSizes` hook (#189)
* Update dependencies (#190)

### Fixed

* Correct thread pool size calculation in ImageLoader (#177)
* Prevented layout shift in the bookshelf grid when the vertical scrollbar appears or disappears (#179)
* Fixed an issue where text in the `AutoScrollTypography` component would start scrolling immediately instead of respecting the configured delay (#180)
* Fixed an issue in the Bookshelf where the reading progress bar would not reach 100% even when reading the last page of a book (#182)
* Fixed a visual flicker in the Bookshelf where the book grid would momentarily display with an incorrect width upon initial load or when switching views (#183)
* Corrected an incorrect icon displayed in the Startup Settings for "Initial View" (replaced the Language icon with the RocketLaunch icon) (#184)
* Prevented a potential application crash caused by missing `<Suspense>` boundaries when lazily loading components, and optimized initial load UX by switching to static imports (#185)
* Fixed an issue where the `getRecentlyReadBooks` API was called redundantly during initialization when restoring the last read book (#187)
* Fixed a critical crash and excessive memory usage that occurred when opening a large comic file immediately after reading an EPUB novel (#188)

## [2.0.2] - 2026-04-15

### Changed

* Enable window-level keyboard navigation for readers (#165)
* Refactored the project architecture to a Feature-Sliced Design, reorganizing components, hooks, and store logic by domain (`src/features/`) for better maintainability (#166)
* Migrate to Biome for faster linting and formatting (#167)
* Update Vite v7 to v8 (#168)
* Migrate from `epubjs` to `foliate-js` as the core novel rendering engine. (#169)
* Improve image loading performance by processing requests in parallel instead of blocking the application state. (#170)
* Improve rendering performance by preventing unnecessary re-renders (#171)
* Visually represent font families in the font selection dropdown in settings (#172)
* Update dependencies (#173)

## [2.0.1] - 2026-03-30

### Fixed

* Fix reading history not saving correctly (#163)

## [2.0.0] - 2026-03-29

### Added

* Implement the Bookshelf system (UI, state management, and database schema overhaul) (#147)
* Add in-app update feature via Tauri updater (#153)

### Changed

* Migrate from `yarn` to `npm` (#148)
* Change the application identifier to the official GitHub organization domain (`io.github.rookro.rookreader`) (#150)
* Improve input components and performance (#151)
  * Replace the file path input controlled component with a form-based implementation
  * Replace the number input with number spiner
* Improve configuration file structure and centralize settings management (#152)
* Update dependencies (#154)
  * Update rbook from 0.6.x to 0.7.x and adapt to breaking changes
* Display release notes in Markdown format (#157)
* Memoize functions and extract Row component to improve performance (#158)
* Improve `AppState` `Mutex` error handling and offload thumbnail generation to thread (#162)

### Fixed

* Implement a workaround for incorrect glyph orientation occurring in the novel reader only on Linux (#143)
* Show an error dialog when a startup error occurs (#147)
* Increase scroll delay to ensure rendering completes before scrolling (#159)

## [1.9.2] - 2026-02-22

### Changed

* Always enable the EPUB novel reader feature, removing it from experimental features (#135)

### Fixed

* Address Clippy warnings (#133)
* Fix an issue where some characters in the EPUB reader do not display in vertical writing when run on Linux (#134)
* Fix an issue where an error may be displayed due to a lack of runtime in a Windows environment (#136)

## [1.9.1] - 2026-02-15

### Changed

* Display a notification when an error occurs (#125)
* Resize large images to improve performance (#128)
* Display a preview (thumbnail image) while loading images (#129)
* Update dependencies (#130)

### Fixed

* Fix the page panel scroll behavior from `start` to `smart` (#126)
* Adjust the style of the navigation bar buttons to be square (#127)

## [1.9.0] - 2026-02-08

### Added

* Add a feature to close the left panel (#109)
* Support EPUB format archives (#110, #113, #117, #118)
* Allow changing the app's font (#120)

### Changed

* Prevent the left panel size from changing upon window resize (#111)
* Refactor Redux log output and history retrieval processes (#115)
* Introduce caching to GitHub Actions to reduce build time (#116, #119, #122)

### Fixed

* Fix a bug where some log settings were not reflected (#114)
* Fix a bug where the list may not scroll properly (#121)

## [1.8.0] - 2026-01-12

### Added

* Add a history feature (#98)
* Add a feature to toggle file update monitoring on/off (#100)

### Changed

* Change the design of the settings screen (#101)
* Introduce a linter and formatter to the frontend (#102)
* Update dependencies (#103)

### Fixed

* Fix to prevent unnecessary re-rendering (#104)
* Resolve the favicon error that occurs on Windows (#105)
* Handle cases where there is no country code in the language settings (#106)

## [1.7.1] - 2025-12-31

### Fixed

* Code refactoring (#90)
* Fix the tab order on the settings screen (#91)
* Improve the performance of image preloading (#92)

## [1.7.0] - 2025-12-13

### Changed

* Change the file navigator search to perform an AND search with space-separated characters (#85)
* Automatically update the file navigator display when a file is updated (#87)

### Fixed

* Fix an issue of freezing until loading is complete when a large file is loaded (#83)
* Fix an issue where image transfer is slow and takes time to display (#83)
* Appropriately set permissions for `build-app-actions` in GitHub Actions (#84)

## [1.6.0] - 2025-12-07

### Added

* Multi-language support (English, Japanese) (#71)
* Add a feature to change the home path in the file navigator (#73)
* Add a feature to display the first page as a single page (#77)

### Changed

* Improve PKGBUILD and change to download the deb file from GitHub Releases (#75)
* Add backend (Rust) unit tests (#76)
* Change the crate used for PDF rendering to [pdfium-render](https://crates.io/crates/pdfium-render) (#78)
* Update versions of Rust dependency libraries (#79)
* Change to perform page preloading on a separate thread (#80)

## [1.5.2] - 2025-11-28

### Added

* Allow changing the home directory in the file navigator (#73)

### Changed

* Change to hide unsupported extension files in the left pane list (#58)
* Change to display files in the archive in a natural order (#60)
* Design adjustments and code refactoring (#62)
  * Primarily use MUI components and specify styles with `sx` instead of CSS
  * Change comments and README to English
* Improve handling of third-party libraries (#63)
  * Change to download bundled libraries at build time
  * Bundle the license file and make it viewable from the About page
* Design scrollbars according to the theme (#64)
* Add a link to the project page on the About page (#65)
* Add simple usage instructions to the README (#66)

## [1.5.1] - 2025-11-23

### Changed

* Improve rendering performance when there are many items in the left pane list (#53)

### Fixed

* Improve the visibility of the hovered item's color in the left pane list during dark mode (#53)
* Fix a bug where an error may occur when changing a directory or archive file (#54)

## [1.5.0] - 2025-11-22

### Added

* Add a feature to open a directory as an archive (#44)
* Add a feature for developers to display the log directory path and open the log directory (#46)
* Add a sidebar to display a list of images in the archive (#48)
* Add a feature to set the height of PDF rendering images from the settings screen (#49)

### Changed

* Change to not display an outline when hovering over a button (#48)
* Change to persist the panel size (#50)

### Fixed

* Fix a bug where an error occurs when specifying an empty string in the `src` of an `img` tag (#48)

## [1.4.0] - 2025-11-13

### Added

* Add a feature to change the sort criteria and order in the file list (#38)

### Changed

* Change the file list to scroll to the position where the opened file is displayed (#40)
* Improve performance (#41)

### Fixed

* Fix a bug where the right-click menu does not open in the text input box (#39)
* Fix a bug where files are not selected in the file list when opened via drag-and-drop or path specification (#40)
* Fix a bug where returning to the previous page does not display the first page if the first page is landscape (#41)

## [1.3.4] - 2025-11-08

### Fixed

* Fix a bug where the slider is not displayed on Linux (#35)

## [1.3.3] - 2025-11-08

### Changed

* Make the width of the left pane resizable by dragging (#31)
* Update dependency library versions (#32)

### Fixed

* Fix the display position of "page number / total pages" shifting downwards (#31)

## [1.3.2] - 2025-10-12

### Changed

* Display icons in the file list to distinguish between files and directories (#25)
* Always display the file list in ascending alphabetical order (#26)

### Fixed

* Fix the issue where slider marks and tracks are misaligned in RTL display (#25)

## [1.3.1] - 2025-10-11

### Changed

* Make it installable via PKGBUILD (#22)

## [1.3.0] - 2025-10-08

### Added

* Add settings screen and settings file feature (#17)
* Support RAR format archives (#19)

### Fixed

* Fix a bug where page navigation after automatic two-page spread display goes to an unintended page (#16)
* Suppress the display of the context menu (#18)

## [1.2.0] - 2025-09-23

### Added

* Add a feature to navigate pages with arrow keys (#11)
* Add a search feature (#12)
* Add back/forward (history) features (#13)

## [1.1.0] - 2025-09-22

### Added

* Add an image preload feature (#8)

## [1.0.0] - 2025-09-20

### Added

* Add an image viewer feature (#1)
* Add a logging feature (#2)
* Implement a PDF viewer feature (#3)
* Add an automatic two-page spread display feature (#4)
* Add a page navigation feature using the mouse wheel up/down (#5)

[unreleased]: https://github.com/Rookro/RookReader/compare/v2.10.0...HEAD
[2.10.0]: https://github.com/Rookro/RookReader/compare/v2.9.0...v2.10.0
[2.9.0]: https://github.com/Rookro/RookReader/compare/v2.8.2...v2.9.0
[2.8.2]: https://github.com/Rookro/RookReader/compare/v2.8.0...v2.8.2
[2.8.1]: https://github.com/Rookro/RookReader/compare/v2.8.0...v2.8.1
[2.8.0]: https://github.com/Rookro/RookReader/compare/v2.7.1...v2.8.0
[2.7.1]: https://github.com/Rookro/RookReader/compare/v2.7.0...v2.7.1
[2.7.0]: https://github.com/Rookro/RookReader/compare/v2.6.1...v2.7.0
[2.6.1]: https://github.com/Rookro/RookReader/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/Rookro/RookReader/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/Rookro/RookReader/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/Rookro/RookReader/compare/v2.3.1...v2.4.0
[2.3.1]: https://github.com/Rookro/RookReader/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/Rookro/RookReader/compare/v2.2.1...v2.3.0
[2.2.1]: https://github.com/Rookro/RookReader/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/Rookro/RookReader/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/Rookro/RookReader/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/Rookro/RookReader/compare/v2.0.3...v2.1.0
[2.0.3]: https://github.com/Rookro/RookReader/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/Rookro/RookReader/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/Rookro/RookReader/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/Rookro/RookReader/compare/v1.9.2...v2.0.0
[1.9.2]: https://github.com/Rookro/RookReader/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/Rookro/RookReader/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/Rookro/RookReader/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/Rookro/RookReader/compare/v1.7.1...v1.8.0
[1.7.1]: https://github.com/Rookro/RookReader/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/Rookro/RookReader/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/Rookro/RookReader/compare/v1.5.2...v1.6.0
[1.5.2]: https://github.com/Rookro/RookReader/compare/v1.5.1...v1.5.2
[1.5.1]: https://github.com/Rookro/RookReader/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/Rookro/RookReader/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/Rookro/RookReader/compare/v1.3.4...v1.4.0
[1.3.4]: https://github.com/Rookro/RookReader/compare/v1.3.3...v1.3.4
[1.3.3]: https://github.com/Rookro/RookReader/compare/v1.3.2...v1.3.3
[1.3.2]: https://github.com/Rookro/RookReader/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/Rookro/RookReader/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/Rookro/RookReader/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/Rookro/RookReader/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Rookro/RookReader/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Rookro/RookReader/releases/tag/v1.0.0
