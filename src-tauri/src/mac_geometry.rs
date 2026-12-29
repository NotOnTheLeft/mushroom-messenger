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
    pub fn covers(self, screen: &Area) -> bool {
        // Allow one point for rounding when crossing displays with different scales.
        self.x <= screen.x + 1. && self.y <= screen.y + 1.
            && self.x + self.width >= screen.x + screen.width - 1.
            && self.y + self.height >= screen.y + screen.height - 1.
    }

    pub fn center_on(self, screen:&Area)->bool {
        let x=self.x+self.width*0.5;
        let y=self.y+self.height*0.5;
        x>=screen.x && x<screen.x+screen.width && y>=screen.y && y<screen.y+screen.height
    }

    pub fn intersects(self, other: &Area) -> bool {
        self.x < other.x + other.width && self.x + self.width > other.x
            && self.y < other.y + other.height && self.y + self.height > other.y
    }

    pub fn fit(self, screen: &Area) -> (f64,f64) {
        (self.x.clamp(screen.x, screen.x + (screen.width-self.width).max(0.)),
         self.y.clamp(screen.y, screen.y + (screen.height-self.height).max(0.)))
    }
}

#[cfg(target_os = "macos")]
pub fn fullscreen(screen: Area) -> bool {
    use core_foundation::{array::CFArray, base::{CFType, TCFType}, dictionary::CFDictionary,
        number::CFNumber, string::CFString};
    use core_graphics::{geometry::CGRect, window::*};
    // Only window geometry and numeric flags, never capture pixels or inspect titles.
    type Windows = CFArray<CFDictionary<CFString, CFType>>;
    let options = kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements;
    // SAFETY: Core Graphics returns a retained array of window dictionaries. The
    // framework owns its constant string keys. All wrappers stay on this thread.
    let (windows, layer, alpha, owner, bounds) = unsafe {
        let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID);
        if list.is_null() { return false; }
        (Windows::wrap_under_create_rule(list),
         CFString::wrap_under_get_rule(kCGWindowLayer), CFString::wrap_under_get_rule(kCGWindowAlpha),
         CFString::wrap_under_get_rule(kCGWindowOwnerPID), CFString::wrap_under_get_rule(kCGWindowBounds))
    };
    for window in windows.iter() {
        let number = |key: &CFString| window.find(key)?.downcast::<CFNumber>();
        if number(&layer).and_then(|v| v.to_i32()) != Some(0)
            || number(&alpha).and_then(|v| v.to_f64()) == Some(0.)
            || number(&owner).and_then(|v| v.to_i32()) == Some(std::process::id() as i32) {
            continue;
        }
        let Some(rect) = window.find(&bounds).and_then(|v| v.downcast::<CFDictionary>())
            .and_then(|dict| CGRect::from_dict_representation(&dict)) else { continue };
        let area = Area { x:rect.origin.x, y:rect.origin.y, width:rect.size.width, height:rect.size.height };
        // Ignore windows on other displays and small floating helpers.
        if area.intersects(&screen) && area.width > 80. && area.height > 80. {
            return area.covers(&screen);
        }
    }
    false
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
    fn fullscreen_requires_the_whole_display() {
        let screen = Area{x:-1280., y:0., width:1280., height:800.};
        assert!(screen.covers(&screen));
        assert!(Area{x:-1279.5, ..screen}.covers(&screen));
        assert!(!Area{y:25., height:775., ..screen}.covers(&screen));
        assert!(!Area{x:0., ..screen}.covers(&screen));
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

#[test]
fn recover_when_only_padding_remains() {
    let main=Area{x:0.,y:0.,width:1440.,height:850.};
    let pet=Area{x:-315.,y:100.,width:350.,height:140.};
    assert!(pet.intersects(&main));
    assert!(!pet.center_on(&main));
    assert!(pet.center_on(&Area{x:-1440.,..main}));
    assert_eq!(pet.fit(&main),(0.,100.));
}
