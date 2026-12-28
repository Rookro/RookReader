<!-- Source of truth: docs/wiki/ in https://github.com/Rookro/RookReader. Edit it there (same PR as the code change); the GitHub Wiki is overwritten on every release. -->

## Frequently Asked Questions

### Where is my data (database and settings) saved?
RookReader stores its application data — the SQLite database (`rook-reader.db`, with its `-wal` and `-shm` companions while the app runs: collections, tags, series, bookmarks and reading history), the settings file, and the thumbnail cache — in your operating system's standard application data directory:
- **Windows**: `C:\Users\<YourUser>\AppData\Roaming\io.github.rookro.rookreader`
- **Linux**: `~/.local/share/io.github.rookro.rookreader` (or `$XDG_DATA_HOME/io.github.rookro.rookreader`)

### My settings were reset after editing the settings file
If the settings file (`rook-reader_settings.json`) is not a valid JSON object, RookReader starts with the default settings and keeps the damaged file next to it as `rook-reader_settings.json.broken`. A notice at the top of the main window says so until you close it. Reading history is then on again, even if you had turned it off. To get your settings back, close RookReader, delete the new `rook-reader_settings.json`, then fix the damaged file and rename it back to that name (or copy your values from it into the new file instead). Only the most recent damaged file is kept.

Edit the settings file only while RookReader is closed. The app reads it once when it starts and rewrites it whenever a setting changes, including the side-pane tab, the sort orders and the bookshelf grid size, so a change made to the file while the app is running is lost.

If RookReader cannot read the settings file when it starts (for example because another program has it open), it runs on the default settings with reading history off, leaves the file untouched, and shows a notice saying so at the top of the main window until you close it. The next time a setting is saved, it reads the file again: if it can, your settings are restored and the change is applied to them; if it still cannot, the change is not saved.

### The EPUB novel reading feature is not displaying correctly.
The EPUB support is currently an **experimental feature**. Complex formatting, custom CSS, or certain text alignments might not render perfectly yet. We are actively working on improving the EPUB parser and rendering engine.

### Does RookReader support Left-to-Right reading?
Yes. While optimized for right-to-left Japanese content, you can switch the direction of any comic with the direction toggle button in the top app bar. The choice is remembered **per book**; the direction used the first time a book is opened comes from **Settings → Reader → Default page direction**.

### Why is the direction toggle disabled while reading an EPUB?
EPUB novels turn pages in the direction the book itself declares (its page progression direction, or the writing mode of its text: vertical → right-to-left, horizontal → left-to-right). The toggle only shows the detected direction and cannot override it.

## Troubleshooting

### Application crashes on startup (Linux)
Ensure that you have all the required dependencies installed, in particular WebKit2GTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu, `webkit2gtk-4.1` on Arch). If you are using an AppImage, you may need to install `libfuse2` depending on your distribution version. The AppImage needs a system with glibc 2.39 or newer, such as Ubuntu 24.04; on an older one, the terminal shows a message like `GLIBC_2.39 not found`.

### Blank screen or window does not appear (Linux AppImage)
Depending on your Wayland/X11 environment, the AppImage might fail to render the window correctly, resulting in a blank white screen or the window not appearing at all. 
If you encounter this issue, try running the AppImage from the terminal with the following environment variable:
```bash
LD_PRELOAD=/usr/lib/libwayland-client.so ./RookReader_x.x.x_amd64.AppImage
```
Alternatively, we recommend trying a distribution-specific package (such as `.deb` or `.rpm`) instead of the AppImage.

### "… could not be shown" appears instead of a part of the app
That part ran into an error; the rest of the app keeps working. **Try again** shows the part again, with the same book and page. If the error comes back, move to another page with the slider and press **Try again**, or open another book, another side-pane tab, or the other view (bookshelf or reader). When the whole window is affected, use **Reload**. **Open log folder** opens the folder with the details, which help when you [report the problem](https://github.com/Rookro/RookReader/issues).

### Where can I find error logs?
Logs are written both to the terminal (when started from one) and to rotating log files (5 MiB each, the last 10 are kept). The **Developer** tab of the settings window shows the log directory and opens it with one click, and lets you raise the **Log level** (a restart is required). The `logs` directory is located at:
  - **Windows**: `C:\Users\<YourUser>\AppData\Local\io.github.rookro.rookreader\logs`
  - **Linux**: `~/.local/share/io.github.rookro.rookreader/logs` (or `$XDG_DATA_HOME/io.github.rookro.rookreader/logs`)

### Where are the window sizes saved? (Linux)
On Linux, RookReader saves the size of the main and settings windows in `~/.local/share/io.github.rookro.rookreader/window-size.json` (or `$XDG_DATA_HOME/io.github.rookro.rookreader/window-size.json`). If the file is missing or damaged, the windows open at their default size. To reset the sizes, close RookReader and delete `window-size.json`.
