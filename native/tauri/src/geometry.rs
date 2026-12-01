//! Where the window goes. Pure arithmetic in physical pixels, origin at the
//! top left, so it can be tested without a screen.

use serde::{Deserialize, Serialize};

/// Gap between the window and the screen edges, in logical pixels.
pub const MARGIN: f64 = 16.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Size {
    Small,
    Medium,
    Large,
}

impl Size {
    pub const ALL: [Size; 3] = [Size::Small, Size::Medium, Size::Large];

    /// Width and height in logical pixels. The same three sizes as the macOS window.
    pub fn logical(self) -> (f64, f64) {
        match self {
            Size::Small => (200.0, 250.0),
            Size::Medium => (280.0, 350.0),
            Size::Large => (400.0, 500.0),
        }
    }

    pub fn physical(self, scale: f64) -> (i32, i32) {
        let (w, h) = self.logical();
        ((w * scale).round() as i32, (h * scale).round() as i32)
    }

    pub fn id(self) -> &'static str {
        match self {
            Size::Small => "size:small",
            Size::Medium => "size:medium",
            Size::Large => "size:large",
        }
    }

    pub fn title(self) -> &'static str {
        match self {
            Size::Small => "Small",
            Size::Medium => "Medium",
            Size::Large => "Large",
        }
    }
}

/// What is remembered between runs.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Saved {
    pub size: Size,
    /// True once the user has dragged the window out of the corner.
    pub moved: bool,
    pub x: i32,
    pub y: i32,
}

impl Default for Saved {
    fn default() -> Self {
        Saved { size: Size::Medium, moved: false, x: 0, y: 0 }
    }
}

/// Top-left position that puts a window of `size` in the bottom-right corner of `work`.
pub fn corner(size: (i32, i32), work: Rect, margin: i32) -> (i32, i32) {
    (work.x + work.w - size.0 - margin, work.y + work.h - size.1 - margin)
}

/// True when enough of the frame is on some screen to grab it.
pub fn reachable(frame: Rect, screens: &[Rect]) -> bool {
    screens.iter().any(|s| {
        let w = (frame.x + frame.w).min(s.x + s.w) - frame.x.max(s.x);
        let h = (frame.y + frame.h).min(s.y + s.h) - frame.y.max(s.y);
        w >= 60 && h >= 60
    })
}

/// Where to open: the remembered spot if it is still on a screen, otherwise the corner.
pub fn resolve(saved: &Saved, size: (i32, i32), work: Rect, screens: &[Rect], margin: i32) -> (i32, i32) {
    if saved.moved {
        let frame = Rect { x: saved.x, y: saved.y, w: size.0, h: size.1 };
        if reachable(frame, screens) {
            return (saved.x, saved.y);
        }
    }
    corner(size, work, margin)
}

/// Position after a resize that keeps the bottom-right corner where it is.
pub fn anchored(old: Rect, new_size: (i32, i32)) -> (i32, i32) {
    (old.x + old.w - new_size.0, old.y + old.h - new_size.1)
}

/// Two positions count as the same if they differ only by display rounding.
pub fn same_spot(a: (i32, i32), b: (i32, i32)) -> bool {
    (a.0 - b.0).abs() <= 2 && (a.1 - b.1).abs() <= 2
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect { x: 0, y: 25, w: 1440, h: 800 };

    #[test]
    fn corner_is_bottom_right_inside_the_margin() {
        assert_eq!(corner((280, 350), SCREEN, 16), (1440 - 280 - 16, 25 + 800 - 350 - 16));
    }

    #[test]
    fn corner_respects_a_screen_that_does_not_start_at_zero() {
        let second = Rect { x: 1440, y: -200, w: 2560, h: 1400 };
        assert_eq!(corner((280, 350), second, 16), (1440 + 2560 - 296, -200 + 1400 - 366));
    }

    #[test]
    fn sizes_scale_with_the_display() {
        assert_eq!(Size::Medium.physical(1.0), (280, 350));
        assert_eq!(Size::Medium.physical(2.0), (560, 700));
        assert_eq!(Size::Small.physical(1.5), (300, 375));
    }

    #[test]
    fn an_untouched_window_opens_in_the_corner() {
        let saved = Saved::default();
        assert_eq!(resolve(&saved, (280, 350), SCREEN, &[SCREEN], 16), corner((280, 350), SCREEN, 16));
    }

    #[test]
    fn a_dragged_window_reopens_where_it_was_left() {
        let saved = Saved { size: Size::Medium, moved: true, x: 120, y: 140 };
        assert_eq!(resolve(&saved, (280, 350), SCREEN, &[SCREEN], 16), (120, 140));
    }

    #[test]
    fn a_spot_that_is_no_longer_on_any_screen_falls_back_to_the_corner() {
        let saved = Saved { size: Size::Medium, moved: true, x: 99_999, y: 99_999 };
        assert_eq!(resolve(&saved, (280, 350), SCREEN, &[SCREEN], 16), corner((280, 350), SCREEN, 16));
    }

    #[test]
    fn a_sliver_on_screen_is_not_reachable_but_a_handful_is() {
        let sliver = Rect { x: 1440 - 10, y: 100, w: 280, h: 350 };
        let handful = Rect { x: 1440 - 80, y: 100, w: 280, h: 350 };
        assert!(!reachable(sliver, &[SCREEN]));
        assert!(reachable(handful, &[SCREEN]));
    }

    #[test]
    fn resizing_keeps_the_bottom_right_corner() {
        let old = Rect { x: 1000, y: 400, w: 280, h: 350 };
        let pos = anchored(old, (400, 500));
        assert_eq!((pos.0 + 400, pos.1 + 500), (old.x + old.w, old.y + old.h));
    }

    #[test]
    fn saved_state_round_trips_through_json() {
        let saved = Saved { size: Size::Large, moved: true, x: -30, y: 12 };
        let text = serde_json::to_string(&saved).unwrap();
        assert_eq!(text, r#"{"size":"large","moved":true,"x":-30,"y":12}"#);
        assert_eq!(serde_json::from_str::<Saved>(&text).unwrap(), saved);
    }

    #[test]
    fn rounding_differences_count_as_the_same_spot() {
        assert!(same_spot((100, 200), (101, 198)));
        assert!(!same_spot((100, 200), (104, 200)));
    }
}
