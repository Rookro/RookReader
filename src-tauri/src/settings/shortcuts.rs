//! Keyboard and mouse shortcuts: the commands, their defaults, the combo notation, and the
//! healing and patching that keep the stored overrides valid.

use std::collections::BTreeMap;
use std::fmt::Display;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::{Error, Result};

/// A command of the reader view, outside the side pane.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    specta::Type,
    strum_macros::EnumIter,
    strum_macros::IntoStaticStr,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
pub enum ReaderCommand {
    /// Turns to the page on the left.
    PageLeft,
    /// Turns to the page on the right.
    PageRight,
    /// Turns to the next page.
    NextPage,
    /// Turns to the previous page.
    PreviousPage,
    /// Goes to the first page.
    FirstPage,
    /// Goes to the last page.
    LastPage,
    /// Opens the next book.
    NextBook,
    /// Opens the previous book.
    PreviousBook,
    /// Turns the two-page spread on or off.
    ToggleSpread,
    /// Shifts the spread by one page.
    ShiftSpread,
    /// Switches the reading direction.
    ToggleDirection,
    /// Adds or removes a bookmark on the current page.
    ToggleBookmark,
    /// Shows or hides the side pane.
    ToggleSidePane,
    /// Goes back in the reading history.
    HistoryBack,
    /// Goes forward in the reading history.
    HistoryForward,
    /// Shows or hides the loupe.
    ToggleLoupe,
}

/// A command of the side pane.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    specta::Type,
    strum_macros::EnumIter,
    strum_macros::IntoStaticStr,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
pub enum SidePaneCommand {
    /// Moves the keyboard back to the reader.
    ReturnToReader,
    /// Shows the next side-pane panel.
    NextSidePanel,
    /// Shows the previous side-pane panel.
    PreviousSidePanel,
    /// Opens the parent folder in the File Navigator.
    FileNavigatorParentFolder,
    /// Opens the home folder in the File Navigator.
    FileNavigatorHome,
    /// Goes back in the File Navigator.
    FileNavigatorBack,
    /// Goes forward in the File Navigator.
    FileNavigatorForward,
    /// Reloads the File Navigator.
    FileNavigatorRefresh,
    /// Focuses the File Navigator's path box.
    FileNavigatorFocusPath,
}

/// A command of the bookshelf view.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    specta::Type,
    strum_macros::EnumIter,
    strum_macros::IntoStaticStr,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
pub enum BookshelfCommand {
    /// Focuses the search box.
    FocusSearch,
    /// Goes to the book being read.
    GoToReadingBook,
}

/// A command of the reader, the side pane and the bookshelf alike.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    specta::Type,
    strum_macros::EnumIter,
    strum_macros::IntoStaticStr,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
pub enum GlobalCommand {
    /// Switches between the reader and the bookshelf.
    ToggleReaderBookshelf,
    /// Opens the settings window.
    OpenSettings,
    /// Turns full screen on or off.
    ToggleFullscreen,
    /// Moves the keyboard to the next area.
    NextArea,
    /// Moves the keyboard to the previous area.
    PreviousArea,
}

/// A command of the settings window.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    specta::Type,
    strum_macros::EnumIter,
    strum_macros::IntoStaticStr,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
pub enum SettingsWindowCommand {
    /// Shows the next tab.
    NextTab,
    /// Shows the previous tab.
    PreviousTab,
    /// Saves an unsaved field, or else closes the window.
    Close,
    /// Closes the window.
    CloseNow,
}

/// Where a set of commands applies. Declared in healing order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShortcutScope {
    /// The reader, the side pane and the bookshelf.
    Global,
    /// The reader view, outside the side pane.
    Reader,
    /// The side pane.
    SidePane,
    /// The bookshelf view.
    Bookshelf,
    /// The settings window.
    SettingsWindow,
}

impl ShortcutScope {
    /// Every scope, in healing order.
    const ALL: [ShortcutScope; 5] = [
        Self::Global,
        Self::Reader,
        Self::SidePane,
        Self::Bookshelf,
        Self::SettingsWindow,
    ];

    /// The scope's key in [`ShortcutSettings`]' JSON document.
    fn key(self) -> &'static str {
        match self {
            Self::Global => "global",
            Self::Reader => "reader",
            Self::SidePane => "sidePane",
            Self::Bookshelf => "bookshelf",
            Self::SettingsWindow => "settingsWindow",
        }
    }

    fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|scope| scope.key() == key)
    }

    fn takes_mouse(self) -> bool {
        matches!(self, Self::Global | Self::Reader)
    }

    fn takes_clicks(self) -> bool {
        matches!(self, Self::Reader)
    }
}

/// The stored shortcut overrides, one map per scope.
///
/// A command that is absent uses its default, `[]` leaves it unbound, and a list replaces the
/// default.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct ShortcutSettings {
    /// Overrides for the reader view.
    pub reader: BTreeMap<ReaderCommand, Vec<String>>,
    /// Overrides for the side pane.
    pub side_pane: BTreeMap<SidePaneCommand, Vec<String>>,
    /// Overrides for the bookshelf view.
    pub bookshelf: BTreeMap<BookshelfCommand, Vec<String>>,
    /// Overrides for the reader, the side pane and the bookshelf alike.
    pub global: BTreeMap<GlobalCommand, Vec<String>>,
    /// Overrides for the settings window.
    pub settings_window: BTreeMap<SettingsWindowCommand, Vec<String>>,
}

fn bindings<C: Ord>(entries: Vec<(C, Vec<&str>)>) -> BTreeMap<C, Vec<String>> {
    entries
        .into_iter()
        .map(|(command, combos)| (command, combos.into_iter().map(String::from).collect()))
        .collect()
}

/// The default shortcuts, exported to the frontend as `DEFAULT_SHORTCUTS`.
///
/// # Returns
///
/// Every command with its default list, `[]` for the commands that are unbound by default.
pub fn default_shortcuts() -> ShortcutSettings {
    use BookshelfCommand as B;
    use GlobalCommand as G;
    use ReaderCommand as R;
    use SettingsWindowCommand as W;
    use SidePaneCommand as P;
    ShortcutSettings {
        reader: bindings(vec![
            (R::PageLeft, vec!["ArrowLeft"]),
            (R::PageRight, vec!["ArrowRight"]),
            (
                R::NextPage,
                vec!["Space", "PageDown", "ArrowDown", "MouseLeft"],
            ),
            (
                R::PreviousPage,
                vec!["Shift+Space", "PageUp", "ArrowUp", "MouseRight"],
            ),
            (R::FirstPage, vec!["Home"]),
            (R::LastPage, vec!["End"]),
            (R::NextBook, vec!["Ctrl+PageDown"]),
            (R::PreviousBook, vec!["Ctrl+PageUp"]),
            (R::ToggleSpread, vec!["S"]),
            (R::ShiftSpread, vec!["Shift+S"]),
            (R::ToggleDirection, vec!["D"]),
            (R::ToggleBookmark, vec!["B"]),
            (R::ToggleSidePane, vec!["P"]),
            (R::HistoryBack, vec!["MouseBack"]),
            (R::HistoryForward, vec!["MouseForward"]),
            (R::ToggleLoupe, vec!["MouseMiddle"]),
        ]),
        side_pane: bindings(vec![
            (P::ReturnToReader, vec!["Escape"]),
            (P::NextSidePanel, vec!["Ctrl+Tab"]),
            (P::PreviousSidePanel, vec!["Ctrl+Shift+Tab"]),
            (P::FileNavigatorParentFolder, vec![]),
            (P::FileNavigatorHome, vec![]),
            (P::FileNavigatorBack, vec![]),
            (P::FileNavigatorForward, vec![]),
            (P::FileNavigatorRefresh, vec![]),
            (P::FileNavigatorFocusPath, vec![]),
        ]),
        bookshelf: bindings(vec![
            (B::FocusSearch, vec!["Ctrl+F"]),
            (B::GoToReadingBook, vec!["R"]),
        ]),
        global: bindings(vec![
            (G::ToggleReaderBookshelf, vec!["L"]),
            (G::OpenSettings, vec!["Ctrl+,"]),
            (G::ToggleFullscreen, vec!["F11"]),
            (G::NextArea, vec!["F6"]),
            (G::PreviousArea, vec!["Shift+F6"]),
        ]),
        settings_window: bindings(vec![
            (W::NextTab, vec!["Ctrl+Tab"]),
            (W::PreviousTab, vec!["Ctrl+Shift+Tab"]),
            (W::Close, vec!["Escape"]),
            (W::CloseNow, vec!["Ctrl+W"]),
        ]),
    }
}

/// The scopes whose bindings must not share an input with `scope`'s.
///
/// # Arguments
///
/// * `scope` - The scope to check.
///
/// # Returns
///
/// The colliding scopes, `scope` itself included.
pub fn collides_with(scope: ShortcutScope) -> &'static [ShortcutScope] {
    use ShortcutScope::*;
    match scope {
        Global => &[Global, Reader, SidePane, Bookshelf],
        Reader => &[Reader, Global],
        SidePane => &[SidePane, Global],
        Bookshelf => &[Bookshelf, Global],
        // The settings window is another window.
        SettingsWindow => &[SettingsWindow],
    }
}

/// The modifiers, in canonical order.
const MODIFIERS: [&str; 4] = ["Ctrl", "Alt", "Shift", "Meta"];

const MOUSE_BUTTONS: [&str; 3] = ["MouseMiddle", "MouseBack", "MouseForward"];

/// The buttons bound as clicks in the reading area; only these take a `@left` / `@right` zone.
const CLICK_BUTTONS: [&str; 2] = ["MouseLeft", "MouseRight"];

const CLICK_ZONES: [&str; 2] = ["left", "right"];

/// Keys that never form a shortcut: modifiers, locks, and the IME and composition keys.
const NON_BINDABLE_KEYS: &[&str] = &[
    "Control",
    "Alt",
    "Shift",
    "Meta",
    "AltGraph",
    "CapsLock",
    "NumLock",
    "ScrollLock",
    "OS",
    "Fn",
    "FnLock",
    "Super",
    "Hyper",
    "Symbol",
    "SymbolLock",
    "Process",
    "Dead",
    "Compose",
    "Convert",
    "NonConvert",
    "ModeChange",
    "AllCandidates",
    "CodeInput",
    "NextCandidate",
    "PreviousCandidate",
    "SingleCandidate",
    "GroupFirst",
    "GroupLast",
    "GroupNext",
    "GroupPrevious",
    "Alphanumeric",
    "KanaMode",
    "KanjiMode",
    "Hiragana",
    "Katakana",
    "HiraganaKatakana",
    "Zenkaku",
    "Hankaku",
    "ZenkakuHankaku",
    "Eisu",
    "Romaji",
    "HangulMode",
    "HanjaMode",
    "JunjaMode",
    "FinalMode",
];

/// Splits a combo into the modifiers it holds (in [`MODIFIERS`] order) and its key, or
/// `None` when a modifier repeats.
fn split_combo(combo: &str) -> Option<([bool; 4], &str)> {
    let mut held = [false; 4];
    let mut key = combo;
    while let Some((index, rest)) = MODIFIERS
        .iter()
        .enumerate()
        .find_map(|(index, modifier)| Some((index, key.strip_prefix(modifier)?.strip_prefix('+')?)))
    {
        if held[index] {
            return None;
        }
        held[index] = true;
        key = rest;
    }
    Some((held, key))
}

fn join_combo(held: [bool; 4], key: &str) -> String {
    MODIFIERS
        .iter()
        .zip(held)
        .filter_map(|(modifier, held)| held.then_some(*modifier))
        .chain([key])
        .collect::<Vec<_>>()
        .join("+")
}

/// Splits a click's key into its button and zone. Any other key comes back whole, without a
/// zone; `None` means a key that starts with a click button but is not one.
fn split_zone(key: &str) -> Option<(&str, Option<&str>)> {
    let Some(button) = CLICK_BUTTONS.into_iter().find(|b| key.starts_with(b)) else {
        return Some((key, None));
    };
    match &key[button.len()..] {
        "" => Some((button, None)),
        rest => {
            let zone = rest.strip_prefix('@')?;
            CLICK_ZONES.contains(&zone).then_some((button, Some(zone)))
        }
    }
}

/// The modifiers, button and zone of a click combo, or `None` for any other combo.
fn split_click(combo: &str) -> Option<([bool; 4], &str, Option<&str>)> {
    let (held, key) = split_combo(combo)?;
    let (button, zone) = split_zone(key)?;
    CLICK_BUTTONS
        .contains(&button)
        .then_some((held, button, zone))
}

fn is_bindable_key(key: &str) -> bool {
    let Some((key, _)) = split_zone(key) else {
        return false;
    };
    !key.is_empty()
        && (key == "+" || !key.contains('+'))
        && !key.chars().any(char::is_control)
        && key != "Unidentified"
        && (!key.starts_with("Mouse")
            || MOUSE_BUTTONS.contains(&key)
            || CLICK_BUTTONS.contains(&key))
        && !NON_BINDABLE_KEYS.contains(&key)
}

/// Brings a combo to the notation `combo.ts` writes: `Ctrl+Alt+Shift+Meta+Key`, with `" "`
/// as `Space`, a single ASCII letter upper-cased, and a click's `@left` / `@right` kept.
///
/// # Arguments
///
/// * `combo` - The combo to read, such as `Shift+Alt+x`.
///
/// # Returns
///
/// The canonical form, or `None` when the string is not a bindable combo.
pub fn canonicalize_combo(combo: &str) -> Option<String> {
    let (held, key) = split_combo(combo)?;
    let key = match key {
        " " => "Space".to_string(),
        k if k.len() == 1 && k.as_bytes()[0].is_ascii_lowercase() => k.to_ascii_uppercase(),
        k => k.to_string(),
    };
    is_bindable_key(&key).then(|| join_combo(held, &key))
}

/// Whether a canonical combo is a mouse button, with or without modifiers.
///
/// # Arguments
///
/// * `combo` - A canonical combo.
///
/// # Returns
///
/// `true` when its key is `MouseMiddle`, `MouseBack` or `MouseForward`.
pub fn is_mouse_combo(combo: &str) -> bool {
    split_combo(combo).is_some_and(|(_, key)| MOUSE_BUTTONS.contains(&key))
}

/// Whether a canonical combo is a left or right click, with or without modifiers and zone.
///
/// # Arguments
///
/// * `combo` - A canonical combo.
///
/// # Returns
///
/// `true` when its key is `MouseLeft` or `MouseRight`, with or without `@left` / `@right`.
pub fn is_click_combo(combo: &str) -> bool {
    split_click(combo).is_some()
}

/// Whether two canonical combos would both match one input: they are equal, or they are the
/// same click with the same modifiers and at least one of them covers the whole area.
fn combos_overlap(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    match (split_click(a), split_click(b)) {
        (Some((held_a, button_a, zone_a)), Some((held_b, button_b, zone_b))) => {
            held_a == held_b && button_a == button_b && (zone_a.is_none() || zone_b.is_none())
        }
        _ => false,
    }
}

/// One command's default and stored override, with the scope erased so every scope goes
/// through the same code.
struct Row {
    scope: ShortcutScope,
    command: &'static str,
    default: Vec<String>,
    stored: Option<Vec<String>>,
}

impl Row {
    fn effective(&self) -> &[String] {
        self.stored.as_deref().unwrap_or(&self.default)
    }

    fn path(&self) -> String {
        format!("shortcuts.{}.{}", self.scope.key(), self.command)
    }
}

/// One row per command, in healing order: scope order, then declaration order.
fn rows(overrides: &ShortcutSettings) -> Vec<Row> {
    let defaults = default_shortcuts();
    let mut rows = Vec::new();
    push_rows(
        &mut rows,
        ShortcutScope::Global,
        defaults.global,
        &overrides.global,
    );
    push_rows(
        &mut rows,
        ShortcutScope::Reader,
        defaults.reader,
        &overrides.reader,
    );
    push_rows(
        &mut rows,
        ShortcutScope::SidePane,
        defaults.side_pane,
        &overrides.side_pane,
    );
    push_rows(
        &mut rows,
        ShortcutScope::Bookshelf,
        defaults.bookshelf,
        &overrides.bookshelf,
    );
    push_rows(
        &mut rows,
        ShortcutScope::SettingsWindow,
        defaults.settings_window,
        &overrides.settings_window,
    );
    rows
}

fn push_rows<C>(
    rows: &mut Vec<Row>,
    scope: ShortcutScope,
    defaults: BTreeMap<C, Vec<String>>,
    overrides: &BTreeMap<C, Vec<String>>,
) where
    C: Ord + Copy + Into<&'static str>,
{
    rows.extend(defaults.into_iter().map(|(command, default)| Row {
        scope,
        command: command.into(),
        default,
        stored: overrides.get(&command).cloned(),
    }));
}

fn find_row<'a>(rows: &'a mut [Row], scope: ShortcutScope, command: &str) -> Option<&'a mut Row> {
    rows.iter_mut()
        .find(|row| row.scope == scope && row.command == command)
}

/// The stored overrides of `rows`, as [`ShortcutSettings`]' JSON document.
fn overrides_json(rows: &[Row]) -> Value {
    let scopes = ShortcutScope::ALL.into_iter().map(|scope| {
        let commands: Map<String, Value> = rows
            .iter()
            .filter(|row| row.scope == scope)
            .filter_map(|row| Some((row.command.to_string(), Value::from(row.stored.clone()?))))
            .collect();
        (scope.key().to_string(), Value::Object(commands))
    });
    Value::Object(scopes.collect())
}

/// Heals the stored shortcuts in a raw settings document, in the spec's load order:
/// structure, entries, the loupe migration, collisions, then defaults. Logs every change.
///
/// # Arguments
///
/// * `raw` - The whole settings document, as read from the store. Anything but an object is
///   left alone.
pub(super) fn heal_shortcuts(raw: &mut Value) {
    let Some(root) = raw.as_object_mut() else {
        return;
    };
    let mut rows = rows(&ShortcutSettings::default());
    match root.get("shortcuts") {
        Some(Value::Object(stored)) => read_stored_overrides(&mut rows, stored),
        Some(other) => {
            log::warn!("settings: dropping 'shortcuts', which is not an object: {other}")
        }
        None => {}
    }
    migrate_loupe_key(root, &mut rows);
    drop_colliding_inputs(&mut rows);
    for path in drop_default_equal_overrides(&mut rows) {
        log::warn!("settings: dropping '{path}', which equals its default");
    }
    root.insert("shortcuts".to_string(), overrides_json(&rows));
}

/// Drops each override equal to its default and returns the paths of those dropped.
fn drop_default_equal_overrides(rows: &mut [Row]) -> Vec<String> {
    rows.iter_mut()
        .filter(|row| row.stored.as_ref() == Some(&row.default))
        .map(|row| {
            row.stored = None;
            row.path()
        })
        .collect()
}

/// Reads the stored overrides into `rows`, dropping unknown scopes and commands, values that
/// are not lists, combos that are invalid or not allowed in their scope, and combos that
/// overlap an earlier one of the same command.
fn read_stored_overrides(rows: &mut [Row], stored: &Map<String, Value>) {
    for (scope_key, commands) in stored {
        let Some(scope) = ShortcutScope::from_key(scope_key) else {
            log::warn!("settings: dropping unknown shortcut scope '{scope_key}'");
            continue;
        };
        let Value::Object(commands) = commands else {
            log::warn!("settings: dropping 'shortcuts.{scope_key}', which is not an object");
            continue;
        };
        for (command, combos) in commands {
            let Some(row) = find_row(rows, scope, command) else {
                log::warn!("settings: dropping unknown shortcut 'shortcuts.{scope_key}.{command}'");
                continue;
            };
            let Value::Array(combos) = combos else {
                log::warn!("settings: dropping '{}', which is not a list", row.path());
                continue;
            };
            let mut kept: Vec<String> = Vec::new();
            for combo in combos
                .iter()
                .filter_map(Value::as_str)
                .filter_map(canonicalize_combo)
            {
                if (scope.takes_mouse() || !is_mouse_combo(&combo))
                    && (scope.takes_clicks() || !is_click_combo(&combo))
                    && !kept.iter().any(|k| combos_overlap(k, &combo))
                {
                    kept.push(combo);
                }
            }
            if !combos.is_empty() && kept.is_empty() {
                log::warn!(
                    "settings: dropping '{}', which holds no valid shortcut; it uses its defaults",
                    row.path()
                );
                continue;
            }
            if combos
                .iter()
                .map(Value::as_str)
                .ne(kept.iter().map(|k| Some(k.as_str())))
            {
                log::warn!("settings: healing '{}' to {kept:?}", row.path());
            }
            row.stored = Some(kept);
        }
    }
}

/// Moves the loupe's old `reader.comic.loupe.toggleKey` to `reader.toggleLoupe`, taking its
/// input from the commands it collides with, and removes the old key.
fn migrate_loupe_key(root: &mut Map<String, Value>, rows: &mut [Row]) {
    let Some(old) = root
        .get_mut("reader")
        .and_then(|reader| reader.get_mut("comic"))
        .and_then(|comic| comic.get_mut("loupe"))
        .and_then(Value::as_object_mut)
        .and_then(|loupe| loupe.remove("toggleKey"))
    else {
        return;
    };
    let Some(loupe) = find_row(
        rows,
        ShortcutScope::Reader,
        ReaderCommand::ToggleLoupe.into(),
    ) else {
        // Not reached: `rows` holds every command.
        log::warn!("settings: dropping the loupe's toggle key {old}; the loupe has no shortcut");
        return;
    };
    if loupe.stored.is_some() {
        log::warn!(
            "settings: dropping the loupe's toggle key; '{}' is already set",
            loupe.path()
        );
        return;
    }
    let Some(combo) = old.as_str().and_then(legacy_combo) else {
        log::warn!("settings: dropping the loupe's unreadable toggle key {old}");
        return;
    };
    if loupe.default == [combo.clone()] {
        log::warn!("settings: dropping the loupe's toggle key, which is its default");
        return;
    }
    log::warn!(
        "settings: moving the loupe's toggle key {combo} to '{}'",
        loupe.path()
    );
    loupe.stored = Some(vec![combo.clone()]);

    let colliding = collides_with(ShortcutScope::Reader);
    let loupe_command: &str = ReaderCommand::ToggleLoupe.into();
    for row in rows.iter_mut() {
        let is_loupe = row.scope == ShortcutScope::Reader && row.command == loupe_command;
        if !is_loupe && colliding.contains(&row.scope) && row.effective().contains(&combo) {
            log::warn!(
                "settings: removing {combo} from '{}' for the loupe",
                row.path()
            );
            row.stored = Some(
                row.effective()
                    .iter()
                    .filter(|c| **c != combo)
                    .cloned()
                    .collect(),
            );
        }
    }
}

/// The canonical form of a toggle key the old loupe setting stored, or `None` when it cannot
/// be carried over. The old capture upper-cased every single character; with Shift held, the
/// upper-case key is what the runtime reads. It never recorded a click.
fn legacy_combo(old: &str) -> Option<String> {
    let combo = canonicalize_combo(old)?;
    if is_click_combo(&combo) {
        return None;
    }
    let (held, key) = split_combo(&combo)?;
    // What `ß` became.
    if key == "SS" {
        return None;
    }
    let [_, _, shift, _] = held;
    let mut chars = key.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) if !shift && !c.is_ascii() && c.is_uppercase() => {
            Some(join_combo(held, &c.to_lowercase().to_string()))
        }
        _ => Some(combo),
    }
}

/// Drops each input that overlaps one a colliding scope already owns, visiting overrides
/// before untouched defaults, each in healing order. A command left with nothing becomes `[]`.
fn drop_colliding_inputs(rows: &mut [Row]) {
    let mut owned: Vec<(ShortcutScope, String)> = Vec::new();
    for overridden in [true, false] {
        for row in rows
            .iter_mut()
            .filter(|row| row.stored.is_some() == overridden)
        {
            let colliding = collides_with(row.scope);
            let (kept, lost): (Vec<String>, Vec<String>) =
                row.effective().iter().cloned().partition(|input| {
                    !owned.iter().any(|(scope, owned)| {
                        colliding.contains(scope) && combos_overlap(owned, input)
                    })
                });
            if !lost.is_empty() {
                log::warn!(
                    "settings: removing {lost:?} from '{}', which another shortcut uses",
                    row.path()
                );
                row.stored = Some(kept.clone());
            }
            owned.extend(kept.into_iter().map(|input| (row.scope, input)));
        }
    }
}

fn invalid_patch(reason: impl Display) -> Error {
    Error::Settings(format!("Invalid shortcuts patch: {reason}"))
}

/// Applies a `SettingsPatch::Shortcuts` payload to the current overrides and validates the
/// result.
///
/// A `null` scope resets that scope, a `null` command removes its override, and a list
/// replaces it. Overrides equal to their default are dropped.
///
/// # Arguments
///
/// * `current` - The current overrides.
/// * `patch` - The payload: an object keyed by scope, each an object keyed by command.
///
/// # Returns
///
/// The patched overrides, with every combo canonical.
///
/// # Errors
///
/// Returns `Error::Settings` for an unknown scope or command, a value of the wrong shape, a
/// malformed combo, a combo that repeats or overlaps another within a command, a mouse button
/// or a click in a scope that does not take one, or overlapping inputs bound in two colliding
/// scopes.
pub(super) fn apply_shortcuts_patch(
    current: &ShortcutSettings,
    patch: Value,
) -> Result<ShortcutSettings> {
    let Value::Object(patch) = patch else {
        return Err(invalid_patch("it is not an object"));
    };
    let mut rows = rows(current);
    for (scope_key, commands) in patch {
        let scope = ShortcutScope::from_key(&scope_key)
            .ok_or_else(|| invalid_patch(format!("unknown scope '{scope_key}'")))?;
        let commands = match commands {
            Value::Null => {
                for row in rows.iter_mut().filter(|row| row.scope == scope) {
                    row.stored = None;
                }
                continue;
            }
            Value::Object(commands) => commands,
            _ => return Err(invalid_patch(format!("'{scope_key}' is not an object"))),
        };
        for (command, combos) in commands {
            let row = find_row(&mut rows, scope, &command)
                .ok_or_else(|| invalid_patch(format!("unknown command '{scope_key}.{command}'")))?;
            row.stored = match combos {
                Value::Null => None,
                Value::Array(combos) => Some(
                    combos
                        .iter()
                        .map(|combo| combo.as_str().map(String::from))
                        .collect::<Option<_>>()
                        .ok_or_else(|| {
                            invalid_patch(format!("'{}' holds a non-string", row.path()))
                        })?,
                ),
                _ => return Err(invalid_patch(format!("'{}' is not a list", row.path()))),
            };
        }
    }

    for row in &mut rows {
        let path = row.path();
        let scope = row.scope;
        let Some(combos) = &mut row.stored else {
            continue;
        };
        for combo in combos.iter_mut() {
            *combo = canonicalize_combo(combo)
                .ok_or_else(|| invalid_patch(format!("'{combo}' in '{path}' is not a shortcut")))?;
            if !scope.takes_mouse() && is_mouse_combo(combo) {
                return Err(invalid_patch(format!("'{path}' takes no mouse button")));
            }
            if !scope.takes_clicks() && is_click_combo(combo) {
                return Err(invalid_patch(format!("'{path}' takes no click")));
            }
        }
        if (1..combos.len()).any(|i| combos[..i].iter().any(|c| combos_overlap(c, &combos[i]))) {
            return Err(invalid_patch(format!(
                "'{path}' repeats or overlaps a shortcut"
            )));
        }
    }
    for (index, row) in rows.iter().enumerate() {
        let colliding = collides_with(row.scope);
        for input in row.effective() {
            if let Some((other, o)) = rows[..index]
                .iter()
                .filter(|other| colliding.contains(&other.scope))
                .find_map(|other| {
                    other
                        .effective()
                        .iter()
                        .find(|o| combos_overlap(o, input))
                        .map(|o| (other, o))
                })
            {
                return Err(invalid_patch(format!(
                    "'{input}' in '{}' overlaps '{o}' in '{}'",
                    row.path(),
                    other.path()
                )));
            }
        }
    }

    drop_default_equal_overrides(&mut rows);
    // `rows` erases the scope's command type; the JSON that heal writes restores it.
    Ok(serde_json::from_value(overrides_json(&rows))?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fmt::Debug;
    use strum::IntoEnumIterator;

    #[derive(Deserialize)]
    struct ComboVectors {
        valid: Vec<(String, String)>,
        invalid: Vec<String>,
    }

    fn combo_vectors() -> ComboVectors {
        serde_json::from_str(include_str!("shortcut_combo_vectors.json")).unwrap()
    }

    /// The `shortcuts` document with no override.
    fn no_overrides() -> Value {
        json!({ "reader": {}, "sidePane": {}, "bookshelf": {}, "global": {}, "settingsWindow": {} })
    }

    /// Heals a document holding only `shortcuts` and returns the healed `shortcuts`.
    fn heal(shortcuts: Value) -> Value {
        let mut raw = json!({ "shortcuts": shortcuts });
        heal_shortcuts(&mut raw);
        raw["shortcuts"].clone()
    }

    /// Heals a document whose loupe stored `toggle_key` and returns the healed `shortcuts`.
    fn migrate(toggle_key: Value, shortcuts: Value) -> Value {
        let mut raw = json!({
            "reader": { "comic": { "loupe": { "zoom": 3.0, "toggleKey": toggle_key } } },
            "shortcuts": shortcuts,
        });
        heal_shortcuts(&mut raw);
        assert_eq!(raw["reader"]["comic"]["loupe"], json!({ "zoom": 3.0 }));
        raw["shortcuts"].clone()
    }

    fn patch(current: Value, patch: Value) -> Result<Value> {
        let current: ShortcutSettings = serde_json::from_value(current).unwrap();
        apply_shortcuts_patch(&current, patch).map(|s| serde_json::to_value(s).unwrap())
    }

    fn assert_rejected(current: Value, patch_value: Value) {
        let result = patch(current, patch_value.clone());
        assert!(
            matches!(result, Err(Error::Settings(_))),
            "{patch_value} gave {result:?}"
        );
    }

    /// Asserts that `patch_value` is rejected with an error naming `reason`.
    fn assert_rejected_with(current: Value, patch_value: Value, reason: &str) {
        let result = patch(current, patch_value.clone());
        assert!(
            matches!(&result, Err(Error::Settings(message)) if message.contains(reason)),
            "{patch_value} gave {result:?}"
        );
    }

    // ---- canonicalize_combo ----

    #[test]
    fn combo_vectors_valid_canonicalise() {
        for (combo, canonical) in combo_vectors().valid {
            assert_eq!(
                canonicalize_combo(&combo).as_deref(),
                Some(canonical.as_str()),
                "{combo:?}"
            );
            assert_eq!(
                canonicalize_combo(&canonical).as_deref(),
                Some(canonical.as_str()),
                "{canonical:?} is stable"
            );
        }
    }

    #[test]
    fn combo_vectors_invalid_reject() {
        let invalid = combo_vectors().invalid;
        for combo in &invalid {
            assert_eq!(canonicalize_combo(combo), None, "{combo:?}");
        }
        let first_key = invalid.iter().position(|c| c == "Control").unwrap();
        assert_eq!(NON_BINDABLE_KEYS, &invalid[first_key..]);
    }

    #[test]
    fn combos_overlap_whole_and_half() {
        assert!(combos_overlap("MouseLeft", "MouseLeft@left"));
        assert!(combos_overlap("MouseLeft@right", "MouseLeft"));
        assert!(combos_overlap("MouseLeft", "MouseLeft"));
    }

    #[test]
    fn combos_overlap_not_across_halves_modifiers_or_buttons() {
        assert!(!combos_overlap("MouseLeft@left", "MouseLeft@right"));
        assert!(!combos_overlap("Ctrl+MouseLeft", "MouseLeft@left"));
        assert!(!combos_overlap("MouseLeft", "MouseRight"));
    }

    // ---- defaults ----

    fn assert_complete<C>(defaults: &BTreeMap<C, Vec<String>>)
    where
        C: IntoEnumIterator + Ord + Copy + Debug + Serialize + Into<&'static str>,
    {
        for command in C::iter() {
            assert!(
                defaults.contains_key(&command),
                "{command:?} has no default"
            );
            let name: &'static str = command.into();
            assert_eq!(json!(command), json!(name));
        }
    }

    #[test]
    fn defaults_have_every_command() {
        let defaults = default_shortcuts();
        assert_complete(&defaults.reader);
        assert_complete(&defaults.side_pane);
        assert_complete(&defaults.bookshelf);
        assert_complete(&defaults.global);
        assert_complete(&defaults.settings_window);
        assert_eq!(
            serde_json::to_value(&defaults).unwrap(),
            json!({
                "reader": {
                    "pageLeft": ["ArrowLeft"],
                    "pageRight": ["ArrowRight"],
                    "nextPage": ["Space", "PageDown", "ArrowDown", "MouseLeft"],
                    "previousPage": ["Shift+Space", "PageUp", "ArrowUp", "MouseRight"],
                    "firstPage": ["Home"],
                    "lastPage": ["End"],
                    "nextBook": ["Ctrl+PageDown"],
                    "previousBook": ["Ctrl+PageUp"],
                    "toggleSpread": ["S"],
                    "shiftSpread": ["Shift+S"],
                    "toggleDirection": ["D"],
                    "toggleBookmark": ["B"],
                    "toggleSidePane": ["P"],
                    "historyBack": ["MouseBack"],
                    "historyForward": ["MouseForward"],
                    "toggleLoupe": ["MouseMiddle"],
                },
                "sidePane": {
                    "returnToReader": ["Escape"],
                    "nextSidePanel": ["Ctrl+Tab"],
                    "previousSidePanel": ["Ctrl+Shift+Tab"],
                    "fileNavigatorParentFolder": [],
                    "fileNavigatorHome": [],
                    "fileNavigatorBack": [],
                    "fileNavigatorForward": [],
                    "fileNavigatorRefresh": [],
                    "fileNavigatorFocusPath": [],
                },
                "bookshelf": {
                    "focusSearch": ["Ctrl+F"],
                    "goToReadingBook": ["R"],
                },
                "global": {
                    "toggleReaderBookshelf": ["L"],
                    "openSettings": ["Ctrl+,"],
                    "toggleFullscreen": ["F11"],
                    "nextArea": ["F6"],
                    "previousArea": ["Shift+F6"],
                },
                "settingsWindow": {
                    "nextTab": ["Ctrl+Tab"],
                    "previousTab": ["Ctrl+Shift+Tab"],
                    "close": ["Escape"],
                    "closeNow": ["Ctrl+W"],
                },
            })
        );
    }

    // ---- heal_shortcuts ----

    #[test]
    fn heal_drops_non_object_shortcuts() {
        let mut raw = json!({ "general": { "theme": "dark" }, "shortcuts": 3 });
        heal_shortcuts(&mut raw);
        assert_eq!(
            raw,
            json!({ "general": { "theme": "dark" }, "shortcuts": no_overrides() })
        );

        let healed = heal(json!({ "reader": 3, "global": { "openSettings": ["J"] } }));
        assert_eq!(healed["reader"], json!({}));
        assert_eq!(healed["global"], json!({ "openSettings": ["J"] }));
    }

    #[test]
    fn heal_keeps_siblings_of_unknown_command() {
        let healed = heal(json!({
            "reader": { "bogus": ["J"], "nextPage": ["J"] },
            "bogusScope": { "nextPage": ["K"] },
        }));
        assert_eq!(healed["reader"], json!({ "nextPage": ["J"] }));
        assert_eq!(healed.get("bogusScope"), None);
    }

    #[test]
    fn heal_drops_non_array_value() {
        let healed = heal(json!({ "reader": { "nextPage": 3 } }));
        assert_eq!(healed["reader"], json!({}));
    }

    #[test]
    fn heal_keeps_good_entry_drops_bad() {
        let healed = heal(json!({ "reader": { "nextPage": ["J", "Ctrl+"] } }));
        assert_eq!(healed["reader"], json!({ "nextPage": ["J"] }));
    }

    #[test]
    fn heal_all_bad_falls_back() {
        let healed = heal(json!({ "reader": { "nextPage": ["Ctrl+"] } }));
        assert_eq!(healed["reader"], json!({}));
    }

    #[test]
    fn heal_keeps_explicit_empty() {
        let healed = heal(json!({ "reader": { "nextPage": [] } }));
        assert_eq!(healed["reader"], json!({ "nextPage": [] }));
    }

    #[test]
    fn heal_drops_mouse_in_side_pane() {
        let healed = heal(json!({ "sidePane": { "returnToReader": ["MouseBack"] } }));
        assert_eq!(healed["sidePane"], json!({}));
    }

    #[test]
    fn heal_drops_overlap_within_command() {
        let healed = heal(json!({
            "reader": { "nextPage": ["Space", "MouseLeft", "MouseLeft@left"] }
        }));
        assert_eq!(
            healed["reader"],
            json!({ "nextPage": ["Space", "MouseLeft"] })
        );
        let current: ShortcutSettings = serde_json::from_value(healed).unwrap();
        assert!(apply_shortcuts_patch(
            &current,
            json!({ "bookshelf": { "focusSearch": ["Ctrl+K"] } })
        )
        .is_ok());
    }

    #[test]
    fn heal_drops_click_in_global() {
        let healed = heal(json!({ "global": { "openSettings": ["MouseLeft"] } }));
        assert_eq!(healed, no_overrides());
        let current: ShortcutSettings = serde_json::from_value(healed).unwrap();
        assert!(apply_shortcuts_patch(
            &current,
            json!({ "bookshelf": { "focusSearch": ["Ctrl+K"] } })
        )
        .is_ok());
    }

    #[test]
    fn heal_half_override_takes_whole_click_from_default() {
        let healed = heal(json!({ "reader": { "pageLeft": ["ArrowLeft", "MouseLeft@left"] } }));
        assert_eq!(
            healed["reader"],
            json!({
                "pageLeft": ["ArrowLeft", "MouseLeft@left"],
                "nextPage": ["Space", "PageDown", "ArrowDown"],
            })
        );
    }

    #[test]
    fn heal_canonicalises_and_dedups() {
        let healed = heal(json!({ "reader": { "nextPage": ["j", "J", "ctrl+a"] } }));
        assert_eq!(healed["reader"], json!({ "nextPage": ["J"] }));
    }

    #[test]
    fn heal_override_beats_default() {
        let healed = heal(json!({ "reader": { "toggleBookmark": ["S"] } }));
        assert_eq!(
            healed["reader"],
            json!({ "toggleBookmark": ["S"], "toggleSpread": [] })
        );
    }

    #[test]
    fn heal_global_before_reader() {
        let healed = heal(json!({
            "global": { "openSettings": ["J"] },
            "reader": { "nextPage": ["J"] },
        }));
        assert_eq!(healed["global"], json!({ "openSettings": ["J"] }));
        assert_eq!(healed["reader"], json!({ "nextPage": [] }));
    }

    #[test]
    fn heal_side_pane_override_beats_global_default() {
        let healed = heal(json!({ "sidePane": { "returnToReader": ["F6"] } }));
        assert_eq!(healed["sidePane"], json!({ "returnToReader": ["F6"] }));
        assert_eq!(healed["global"], json!({ "nextArea": [] }));
    }

    #[test]
    fn heal_bookshelf_override_beats_global_default() {
        let healed = heal(json!({ "bookshelf": { "focusSearch": ["L"] } }));
        assert_eq!(healed["bookshelf"], json!({ "focusSearch": ["L"] }));
        assert_eq!(healed["global"], json!({ "toggleReaderBookshelf": [] }));
    }

    #[test]
    fn heal_keeps_mouse_in_global_drops_it_in_settings_window() {
        let healed = heal(json!({
            "global": { "openSettings": ["Ctrl+MouseBack"] },
            "settingsWindow": { "close": ["MouseBack"] },
        }));
        assert_eq!(
            healed["global"],
            json!({ "openSettings": ["Ctrl+MouseBack"] })
        );
        assert_eq!(healed["settingsWindow"], json!({}));
    }

    #[test]
    fn heal_settings_window_keeps_defaults() {
        let mut raw = serde_json::to_value(super::super::AppSettings::default()).unwrap();
        let before = raw.clone();
        heal_shortcuts(&mut raw);
        assert_eq!(raw, before);
        assert_eq!(raw["shortcuts"], no_overrides());
    }

    #[test]
    fn heal_drops_default_equal_override() {
        let healed = heal(json!({
            "reader": { "nextPage": ["Space", "PageDown", "ArrowDown", "MouseLeft"] }
        }));
        assert_eq!(healed["reader"], json!({}));

        let healed = heal(json!({
            "reader": { "nextPage": ["PageDown", "Space", "ArrowDown", "MouseLeft"] }
        }));
        assert_eq!(
            healed["reader"],
            json!({ "nextPage": ["PageDown", "Space", "ArrowDown", "MouseLeft"] })
        );
    }

    // ---- loupe migration ----

    #[test]
    fn migrate_loupe_default_writes_nothing() {
        assert_eq!(migrate(json!("MouseMiddle"), json!({})), no_overrides());
    }

    #[test]
    fn migrate_loupe_lowercase() {
        let healed = migrate(json!("Alt+l"), json!({}));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["Alt+L"] }));
        assert_eq!(healed["global"], json!({}));
    }

    #[test]
    fn migrate_loupe_collision_default() {
        let healed = migrate(json!("L"), json!({}));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["L"] }));
        assert_eq!(healed["global"], json!({ "toggleReaderBookshelf": [] }));
    }

    #[test]
    fn migrate_loupe_collision_space() {
        let healed = migrate(json!("Space"), json!({}));
        assert_eq!(
            healed["reader"],
            json!({ "toggleLoupe": ["Space"], "nextPage": ["PageDown", "ArrowDown", "MouseLeft"] })
        );
    }

    #[test]
    fn migrate_loupe_collision_mouse_back() {
        let healed = migrate(json!("MouseBack"), json!({}));
        assert_eq!(
            healed["reader"],
            json!({ "toggleLoupe": ["MouseBack"], "historyBack": [] })
        );
    }

    #[test]
    fn migrate_loupe_collision_override() {
        let healed = migrate(
            json!("Alt+l"),
            json!({ "global": { "openSettings": ["Alt+l"] } }),
        );
        assert_eq!(healed["global"], json!({ "openSettings": [] }));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["Alt+L"] }));
    }

    #[test]
    fn migrate_loupe_existing_override_wins() {
        let healed = migrate(json!("Z"), json!({ "reader": { "toggleLoupe": ["X"] } }));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["X"] }));
    }

    #[test]
    fn migrate_loupe_empty_keeps_default() {
        assert_eq!(migrate(json!(""), json!({})), no_overrides());
        assert_eq!(migrate(json!(3), json!({})), no_overrides());
    }

    #[test]
    fn migrate_loupe_non_ascii_upper() {
        let healed = migrate(json!("Ü"), json!({}));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["ü"] }));
        let healed = migrate(json!("Ctrl+Ü"), json!({}));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["Ctrl+ü"] }));
    }

    #[test]
    fn migrate_loupe_non_ascii_upper_with_shift_kept() {
        let healed = migrate(json!("Shift+Ü"), json!({}));
        assert_eq!(healed["reader"], json!({ "toggleLoupe": ["Shift+Ü"] }));
    }

    #[test]
    fn legacy_combo_rejects_click() {
        assert_eq!(legacy_combo("MouseLeft"), None);
    }

    #[test]
    fn migrate_loupe_ss_dropped() {
        assert_eq!(migrate(json!("SS"), json!({})), no_overrides());
    }

    // ---- apply_shortcuts_patch ----

    #[test]
    fn patch_rejects_unknown_scope() {
        assert_rejected(json!({}), json!({ "bogus": null }));
    }

    #[test]
    fn patch_rejects_unknown_command() {
        assert_rejected(json!({}), json!({ "reader": { "bogus": null } }));
    }

    #[test]
    fn patch_null_command_resets() {
        let patched = patch(
            json!({ "reader": { "nextPage": ["J"], "toggleBookmark": ["K"] } }),
            json!({ "reader": { "nextPage": null } }),
        )
        .unwrap();
        assert_eq!(patched["reader"], json!({ "toggleBookmark": ["K"] }));
    }

    #[test]
    fn patch_null_scope_resets() {
        let patched = patch(
            json!({ "reader": { "nextPage": ["J"] }, "global": { "openSettings": ["K"] } }),
            json!({ "reader": null }),
        )
        .unwrap();
        assert_eq!(patched["reader"], json!({}));
        assert_eq!(patched["global"], json!({ "openSettings": ["K"] }));
    }

    #[test]
    fn patch_rejects_malformed() {
        assert_rejected(json!({}), json!({ "reader": { "nextPage": ["Ctrl+"] } }));
        assert_rejected(json!({}), json!({ "reader": { "nextPage": [3] } }));
    }

    #[test]
    fn patch_rejects_non_array_command() {
        assert_rejected(json!({}), json!({ "reader": { "nextPage": 3 } }));
        assert_rejected(json!({}), json!({ "reader": 3 }));
        assert_rejected(json!({}), json!(3));
    }

    #[test]
    fn patch_rejects_duplicate_in_command() {
        assert_rejected(json!({}), json!({ "reader": { "nextPage": ["J", "J"] } }));
        assert_rejected(json!({}), json!({ "reader": { "nextPage": ["j", "J"] } }));
    }

    #[test]
    fn patch_rejects_mouse_in_bookshelf() {
        assert_rejected(
            json!({}),
            json!({ "bookshelf": { "focusSearch": ["MouseBack"] } }),
        );
    }

    #[test]
    fn patch_rejects_click_in_global() {
        assert_rejected_with(
            json!({}),
            json!({ "global": { "openSettings": ["MouseRight"] } }),
            "takes no click",
        );
    }

    #[test]
    fn patch_rejects_overlap_across_commands() {
        assert_rejected_with(
            json!({}),
            json!({ "reader": { "toggleLoupe": ["MouseLeft@left"] } }),
            "'MouseLeft@left' in 'shortcuts.reader.toggleLoupe' overlaps 'MouseLeft' in 'shortcuts.reader.nextPage'",
        );
    }

    #[test]
    fn patch_rejects_overlap_within_command() {
        assert_rejected_with(
            json!({ "reader": { "previousPage": ["Shift+Space", "PageUp", "ArrowUp"] } }),
            json!({ "reader": { "toggleLoupe": ["MouseRight@left", "MouseRight"] } }),
            "repeats or overlaps",
        );
    }

    #[test]
    fn patch_rejects_collision() {
        assert_rejected(json!({}), json!({ "reader": { "nextPage": ["S"] } }));
        assert_rejected(json!({}), json!({ "global": { "openSettings": ["S"] } }));
    }

    #[test]
    fn patch_rejects_side_pane_against_global_default() {
        assert_rejected(
            json!({}),
            json!({ "sidePane": { "returnToReader": ["F6"] } }),
        );
        assert_rejected(
            json!({}),
            json!({ "global": { "openSettings": ["Escape"] } }),
        );
    }

    #[test]
    fn patch_rejects_bookshelf_against_global_default() {
        assert_rejected(json!({}), json!({ "bookshelf": { "focusSearch": ["L"] } }));
        assert_rejected(json!({}), json!({ "global": { "openSettings": ["R"] } }));
    }

    #[test]
    fn patch_accepts_mouse_in_global() {
        let patched = patch(
            json!({}),
            json!({ "global": { "openSettings": ["Ctrl+MouseBack"] } }),
        )
        .unwrap();
        assert_eq!(
            patched["global"],
            json!({ "openSettings": ["Ctrl+MouseBack"] })
        );
    }

    #[test]
    fn patch_rejects_mouse_in_settings_window() {
        assert_rejected(
            json!({}),
            json!({ "settingsWindow": { "close": ["MouseBack"] } }),
        );
    }

    #[test]
    fn patch_atomic_move() {
        let patched = patch(
            json!({}),
            json!({ "reader": { "nextPage": ["s"], "toggleSpread": [] } }),
        )
        .unwrap();
        assert_eq!(
            patched["reader"],
            json!({ "nextPage": ["S"], "toggleSpread": [] })
        );
    }

    #[test]
    fn patch_reader_side_pane_no_collision() {
        let patched = patch(json!({}), json!({ "reader": { "nextPage": ["Escape"] } })).unwrap();
        assert_eq!(patched["reader"], json!({ "nextPage": ["Escape"] }));
    }

    #[test]
    fn patch_drops_default_equal() {
        let patched = patch(
            json!({ "reader": { "nextPage": ["J"] } }),
            json!({ "reader": { "nextPage": ["Space", "PageDown", "ArrowDown", "MouseLeft"] } }),
        )
        .unwrap();
        assert_eq!(patched, no_overrides());
    }

    #[test]
    fn patch_switches_click_presets_beside_a_modified_click() {
        let by_side = json!({ "reader": {
            "pageLeft": ["ArrowLeft", "MouseLeft@left"],
            "pageRight": ["ArrowRight", "MouseLeft@right"],
            "nextPage": ["Space", "PageDown", "ArrowDown"],
        } });
        let anywhere =
            json!({ "reader": { "pageLeft": null, "pageRight": null, "nextPage": null } });
        let loupe = json!(["MouseMiddle", "Ctrl+MouseLeft"]);

        let patched = patch(
            json!({ "reader": { "toggleLoupe": loupe.clone() } }),
            by_side.clone(),
        )
        .unwrap();
        let patched = patch(patched, anywhere).unwrap();
        assert_eq!(patched["reader"], json!({ "toggleLoupe": loupe }));
        patch(patched, by_side).unwrap();
    }
}
