/// Tao reports macOS cursor pixels at the primary display's scale, while
/// window positions and sizes use the window's current backing scale.
pub fn relative_to_window(cursor: (f64,f64), primary: f64, backing: f64) -> (f64,f64) {
    let factor = backing / primary;
    (cursor.0 * factor, cursor.1 * factor)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    pub x: f64, pub y: f64, pub width: f64, pub height: f64,
}

impl Area {
    pub fn intersects(self, other: &Area) -> bool {
        self.x < other.x + other.width && self.x + self.width > other.x
            && self.y < other.y + other.height && self.y + self.height > other.y
    }

    pub fn fit(self, screen: &Area) -> (f64,f64) {
        (self.x.clamp(screen.x, screen.x + (screen.width-self.width).max(0.)),
         self.y.clamp(screen.y, screen.y + (screen.height-self.height).max(0.)))
    }
}

/// # Safety
/// Pass a live AppKit NSWindow on the main thread.
#[cfg(target_os = "macos")]
pub unsafe fn pin_to_desktop(raw: *mut std::ffi::c_void) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior as Behavior};
    // SAFETY: native_effect runs on AppKit's main thread. The window is alive
    // for this call and the borrowed pointer never leaves the callback.
    let Some(window) = (unsafe { raw.cast::<NSWindow>().as_ref() }) else { return };
    let mut behavior = window.collectionBehavior();
    // These three Mission Control policies are mutually exclusive.
    behavior.remove(Behavior::Managed | Behavior::Transient);
    behavior.insert(Behavior::Stationary);
    window.setCollectionBehavior(behavior);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mac_cursor_scales() {
        assert_eq!(relative_to_window((3000.,180.),2.,1.),(1500.,90.));
        assert_eq!(relative_to_window((-250.,88.),1.,2.),(-500.,176.));
        assert_eq!(relative_to_window((100.,80.),2.,2.),(100.,80.));
    }
    #[test]
    fn mac_screen_removal_and_menu_bar() {
        let main=Area{x:0.,y:25.,width:1280.,height:720.};
        let left=Area{x:-900.,width:900.,..main};
        let pet=Area{x:-800.,y:-40.,width:460.,height:180.};
        assert!(pet.intersects(&left));
        assert!(!pet.intersects(&main));
        assert_eq!(pet.fit(&main),(0.,25.));
        assert_eq!(Area{x:1300.,y:900.,..pet}.fit(&main),(820.,565.));
        assert!(Area{x:-100.,..pet}.intersects(&main));
    }
}
