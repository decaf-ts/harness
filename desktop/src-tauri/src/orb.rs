//! Rules of the movable microphone (criteria 14 to 24, C20-C31).
//!
//! Pure placement and visibility decisions live here, tested without a window.
//! The Tauri wiring that opens, moves and shows the orb is in `app`.

use serde::{Deserialize, Serialize};

/// Logical size of the idle orb.
pub const ORB_SIZE: f64 = 44.0;
/// Logical size of the panel popup.
pub const PANEL_WIDTH: f64 = 320.0;
/// Logical height of the panel popup.
pub const PANEL_HEIGHT: f64 = 420.0;
/// Gap between the panel and the right edge of the monitor.
pub const PANEL_RIGHT_GAP: f64 = 16.0;
/// Top of the panel under the monitor edge.
pub const PANEL_TOP: f64 = 56.0;
/// Default top-right distance of a floating orb from the right edge.
pub const ORB_DEFAULT_RIGHT: f64 = 120.0;
/// Default top distance of a floating orb.
pub const ORB_DEFAULT_TOP: f64 = 100.0;
/// Bottom gap of a docked orb.
pub const ORB_DOCKED_BOTTOM: f64 = 60.0;
/// Space the orb occupies when clamped to a monitor.
const ORB_MARGIN: f64 = ORB_SIZE;

/// How the orb is shown.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DisplayMode {
    /// Always on the screen, movable.
    #[default]
    Floating,
    /// Visible only while it records, transcribes or gives a notice.
    Docked,
}

impl DisplayMode {
    /// Parses `floating` or `docked`; anything else reads as floating.
    pub fn parse(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "docked" => DisplayMode::Docked,
            _ => DisplayMode::Floating,
        }
    }
}

/// The voice settings the shell holds (door 2).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceConfig {
    /// Whether the voice plugin is on.
    pub enabled: bool,
    /// Keyboard key that starts and ends a recording.
    pub shortcut: String,
    /// `toggle` or `hold`.
    pub shortcut_mode: String,
    /// Display of the orb.
    pub display: DisplayMode,
    /// Opacity of the orb, 0.2 to 1.
    pub opacity: f64,
    /// Whether the orb stays above other windows.
    pub always_on_top: bool,
    /// Stored horizontal place, in logical pixels.
    pub x: Option<f64>,
    /// Stored vertical place, in logical pixels.
    pub y: Option<f64>,
}

impl Default for VoiceConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            shortcut: "F8".to_string(),
            shortcut_mode: "toggle".to_string(),
            display: DisplayMode::Floating,
            opacity: 0.9,
            always_on_top: true,
            x: None,
            y: None,
        }
    }
}

/// Phase of one dictation on the orb page.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrbPhase {
    /// Resting, no dictation.
    Idle,
    /// Capturing the microphone.
    Recording,
    /// Waiting for the transcription and delivery.
    Transcribing,
    /// Showing the end notice.
    Notice,
}

impl OrbPhase {
    /// Parses the phase name the orb page sends; unknown names read as idle.
    pub fn parse(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "recording" => OrbPhase::Recording,
            "transcribing" => OrbPhase::Transcribing,
            "notice" => OrbPhase::Notice,
            _ => OrbPhase::Idle,
        }
    }
}

/// One monitor as the window system reports it: physical pixels and scale.
#[derive(Debug, Clone, PartialEq)]
pub struct Monitor {
    /// Left edge in physical pixels.
    pub x: f64,
    /// Top edge in physical pixels.
    pub y: f64,
    /// Width in physical pixels.
    pub width: f64,
    /// Height in physical pixels.
    pub height: f64,
    /// Scale factor of the monitor.
    pub scale: f64,
}

impl Monitor {
    /// Left edge in logical pixels.
    pub fn logical_x(&self) -> f64 {
        self.x / self.scale.max(1.0)
    }

    /// Top edge in logical pixels.
    pub fn logical_y(&self) -> f64 {
        self.y / self.scale.max(1.0)
    }

    /// Width in logical pixels.
    pub fn logical_width(&self) -> f64 {
        self.width / self.scale.max(1.0)
    }

    /// Height in logical pixels.
    pub fn logical_height(&self) -> f64 {
        self.height / self.scale.max(1.0)
    }
}

/// Clamps a logical orb position into a monitor, keeping the orb inside it.
fn clamp_to(monitor: &Monitor, x: f64, y: f64) -> (f64, f64) {
    let left = monitor.logical_x();
    let top = monitor.logical_y();
    let max_x = (left + monitor.logical_width() - ORB_MARGIN).max(left);
    let max_y = (top + monitor.logical_height() - ORB_MARGIN).max(top);
    (x.clamp(left, max_x), y.clamp(top, max_y))
}

/// Places the orb at `(x, y)`; when it is not inside any monitor it falls back
/// to the primary one and is moved inside it. With no monitors the place stays.
pub fn place_on_monitor(
    x: f64,
    y: f64,
    monitors: &[Monitor],
    primary: Option<usize>,
) -> (f64, f64) {
    if monitors.is_empty() {
        return (x, y);
    }
    for monitor in monitors {
        let left = monitor.logical_x();
        let top = monitor.logical_y();
        let right = left + monitor.logical_width();
        let bottom = top + monitor.logical_height();
        if x >= left && x < right && y >= top && y < bottom {
            return clamp_to(monitor, x, y);
        }
    }
    let index = primary.unwrap_or(0).min(monitors.len() - 1);
    clamp_to(&monitors[index], x, y)
}

/// Floating place after a width change: the window grows or shrinks around
/// its horizontal center, kept whole inside its monitor so the pill is never
/// cut by a screen edge.
pub fn resize_position(
    x: f64,
    y: f64,
    current_width: f64,
    next_width: f64,
    monitors: &[Monitor],
    primary: Option<usize>,
) -> (f64, f64) {
    let centered = x + (current_width - next_width) / 2.0;
    if monitors.is_empty() {
        return (centered, y);
    }
    let monitor = monitors
        .iter()
        .find(|monitor| {
            let left = monitor.logical_x();
            let top = monitor.logical_y();
            x >= left && x < left + monitor.logical_width() && y >= top && y < top + monitor.logical_height()
        })
        .or_else(|| {
            let index = primary.unwrap_or(0).min(monitors.len() - 1);
            monitors.get(index)
        });
    let Some(monitor) = monitor else {
        return (centered, y);
    };
    let left = monitor.logical_x();
    let top = monitor.logical_y();
    let max_x = (left + monitor.logical_width() - next_width).max(left);
    let max_y = (top + monitor.logical_height() - ORB_SIZE).max(top);
    (centered.clamp(left, max_x), y.clamp(top, max_y))
}

/// Floating place of a window of `width`: the stored orb place with the window
/// grown around its horizontal center, kept whole inside its monitor. At the
/// idle orb width it is the stored place itself, so the idle orb never drifts
/// after a wider pill is clamped inward.
pub fn floating_window_position(
    config: &VoiceConfig,
    width: f64,
    monitors: &[Monitor],
    primary: Option<usize>,
) -> (f64, f64) {
    let (x, y) = floating_position(config, monitors, primary);
    if width <= ORB_SIZE {
        return (x, y);
    }
    resize_position(x, y, ORB_SIZE, width, monitors, primary)
}

/// Floating place: the stored one, or near the top-right of the main monitor.
pub fn floating_position(config: &VoiceConfig, monitors: &[Monitor], primary: Option<usize>) -> (f64, f64) {
    if let (Some(x), Some(y)) = (config.x, config.y) {
        return place_on_monitor(x, y, monitors, primary);
    }
    let index = primary.unwrap_or(0).min(monitors.len().saturating_sub(1));
    let Some(monitor) = monitors.get(index) else {
        return (ORB_DEFAULT_RIGHT, ORB_DEFAULT_TOP);
    };
    let x = monitor.logical_x() + monitor.logical_width() - ORB_DEFAULT_RIGHT;
    let y = monitor.logical_y() + ORB_DEFAULT_TOP;
    place_on_monitor(x, y, monitors, Some(index))
}

/// Docked place: bottom center of the main monitor.
pub fn docked_position(width: f64, height: f64, monitor: &Monitor) -> (f64, f64) {
    let x = monitor.logical_x() + (monitor.logical_width() - width) / 2.0;
    let y = monitor.logical_y() + monitor.logical_height() - height - ORB_DOCKED_BOTTOM;
    (x.max(monitor.logical_x()), y.max(monitor.logical_y()))
}

/// Panel place: near the top right of the main monitor.
pub fn panel_position(monitor: &Monitor) -> (f64, f64) {
    let left = monitor.logical_x();
    let top = monitor.logical_y();
    let max_x = (left + monitor.logical_width() - PANEL_WIDTH - PANEL_RIGHT_GAP).max(left);
    let max_y = (top + monitor.logical_height() - PANEL_HEIGHT - PANEL_TOP).max(top);
    (
        (left + monitor.logical_width() - PANEL_WIDTH - PANEL_RIGHT_GAP).clamp(left, max_x),
        (top + PANEL_TOP).clamp(top, max_y),
    )
}

/// Whether the orb window is visible for the display, phase and temporary hide.
pub fn visible_by_display_and_phase(display: DisplayMode, phase: OrbPhase, hidden: bool) -> bool {
    if hidden {
        return false;
    }
    match display {
        DisplayMode::Floating => true,
        DisplayMode::Docked => phase != OrbPhase::Idle,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor(x: f64, y: f64, width: f64, height: f64, scale: f64) -> Monitor {
        Monitor {
            x,
            y,
            width,
            height,
            scale,
        }
    }

    #[test]
    fn place_stays_on_a_monitor() {
        // No monitor known: the place stays as given.
        assert_eq!(place_on_monitor(42.0, 24.0, &[], None), (42.0, 24.0));

        let single = monitor(0.0, 0.0, 1920.0, 1080.0, 1.0);
        assert_eq!(place_on_monitor(100.0, 200.0, std::slice::from_ref(&single), None), (100.0, 200.0));
        assert_eq!(place_on_monitor(5000.0, -20.0, std::slice::from_ref(&single), None), (1920.0 - 44.0, 0.0));

        let scaled = monitor(0.0, 0.0, 3840.0, 2160.0, 2.0);
        assert_eq!(place_on_monitor(100.0, 200.0, std::slice::from_ref(&scaled), None), (100.0, 200.0));
        assert_eq!(
            place_on_monitor(5000.0, 5000.0, std::slice::from_ref(&scaled), None),
            (1920.0 - 44.0, 1080.0 - 44.0)
        );
        assert_eq!(place_on_monitor(-10.0, -10.0, std::slice::from_ref(&scaled), None), (0.0, 0.0));

        let two = [
            single.clone(),
            monitor(1920.0, 0.0, 1920.0, 1080.0, 1.0),
        ];
        // Inside the second monitor it stays there.
        assert_eq!(place_on_monitor(2000.0, 100.0, &two, Some(0)), (2000.0, 100.0));
        // Outside every monitor it goes back to the primary one.
        assert_eq!(place_on_monitor(5000.0, 100.0, &two, Some(0)), (1920.0 - 44.0, 100.0));
        // The second monitor can be the primary.
        assert_eq!(place_on_monitor(5000.0, 100.0, &two, Some(1)), (3840.0 - 44.0, 100.0));
    }

    #[test]
    fn visible_by_display_and_phase() {
        use super::visible_by_display_and_phase as visible;
        for phase in [OrbPhase::Idle, OrbPhase::Recording, OrbPhase::Transcribing, OrbPhase::Notice] {
            assert!(visible(DisplayMode::Floating, phase, false));
            assert!(!visible(DisplayMode::Floating, phase, true));
            assert!(!visible(DisplayMode::Docked, phase, true));
        }
        assert!(!visible(DisplayMode::Docked, OrbPhase::Idle, false));
        for phase in [OrbPhase::Recording, OrbPhase::Transcribing, OrbPhase::Notice] {
            assert!(visible(DisplayMode::Docked, phase, false));
        }
    }

    #[test]
    fn resize_keeps_the_center_and_stays_on_screen() {
        let single = monitor(0.0, 0.0, 1920.0, 1080.0, 1.0);
        // Widening around the center: left moves half the difference.
        assert_eq!(
            resize_position(100.0, 50.0, 44.0, 134.0, std::slice::from_ref(&single), None),
            (55.0, 50.0)
        );
        // Shrinking reverses it.
        assert_eq!(
            resize_position(55.0, 50.0, 134.0, 44.0, std::slice::from_ref(&single), None),
            (100.0, 50.0)
        );
        // Near the right edge the whole pill stays inside the monitor.
        let near_right = resize_position(1876.0, 50.0, 44.0, 134.0, std::slice::from_ref(&single), None);
        assert_eq!(near_right.0, 1920.0 - 134.0);
        // Widening near the left edge clamps at the edge.
        let near_left = resize_position(0.0, 50.0, 44.0, 134.0, std::slice::from_ref(&single), None);
        assert_eq!(near_left.0, 0.0);
        // No monitor known: the center still holds.
        assert_eq!(resize_position(100.0, 50.0, 44.0, 180.0, &[], None), (32.0, 50.0));
    }

    #[test]
    fn floating_window_stays_whole_and_the_idle_orb_does_not_drift() {
        let single = monitor(0.0, 0.0, 1920.0, 1080.0, 1.0);
        let monitors = std::slice::from_ref(&single);
        let default = VoiceConfig::default();
        // Default place (x = 1920 - 120): 134 fits; 220 clamps at the right edge.
        assert_eq!(floating_window_position(&default, 134.0, monitors, None), (1920.0 - 120.0 - 45.0, 100.0));
        assert_eq!(floating_window_position(&default, 220.0, monitors, None), (1920.0 - 220.0, 100.0));
        for width in [44.0, 134.0, 180.0, 220.0] {
            let (x, _) = floating_window_position(&default, width, monitors, None);
            assert!(x >= 0.0 && x + width <= 1920.0, "default place cut at width {width}");
        }
        // Stored near the right edge (the 44 px clamp limit).
        let mut near_edge = VoiceConfig::default();
        near_edge.x = Some(1876.0);
        near_edge.y = Some(50.0);
        for width in [134.0, 220.0] {
            let (x, y) = floating_window_position(&near_edge, width, monitors, None);
            assert_eq!(x, 1920.0 - width, "near-edge place cut at width {width}");
            assert_eq!(y, 50.0);
        }
        // Back at the idle width the stored place is restored: no drift.
        assert_eq!(floating_window_position(&near_edge, ORB_SIZE, monitors, None), (1876.0, 50.0));
        // A width above 44 on a monitor smaller than the window stays in the monitor.
        let tiny = monitor(0.0, 0.0, 200.0, 100.0, 1.0);
        assert_eq!(floating_window_position(&near_edge, 220.0, std::slice::from_ref(&tiny), None), (0.0, 50.0));
    }

    #[test]
    fn panel_opens_near_the_top_right() {
        let single = monitor(0.0, 0.0, 1920.0, 1080.0, 1.0);
        assert_eq!(panel_position(&single), (1920.0 - 320.0 - 16.0, 56.0));
        let scaled = monitor(0.0, 0.0, 3840.0, 2160.0, 2.0);
        assert_eq!(panel_position(&scaled), (1920.0 - 320.0 - 16.0, 56.0));
    }
}
