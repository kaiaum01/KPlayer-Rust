use std::{
    ffi::{c_char, CStr},
    marker::PhantomData,
    rc::Rc,
};
pub const FRAME: usize = 640 * 480 * 3;
extern "C" {
    fn kp_open(full: i32) -> i32;
    fn kp_close();
    fn kp_input() -> i32;
    fn kp_test_size(w: i32, h: i32, pixels: *const u8) -> i32;
    fn kp_pause(paused: i32) -> i32;
    fn kp_draw(frame: *const u8) -> i32;
    fn kp_clear() -> i32;
    fn kp_queue(bytes: *const u8, n: i32) -> i32;
    fn kp_pending() -> i32;
    fn kp_flush() -> i32;
    fn kp_error() -> *const c_char;
}
fn check(ok: i32) -> Result<(), String> {
    if ok != 0 {
        Ok(())
    } else {
        // SDL owns a non-null, thread-local string until the next SDL error.
        Err(unsafe { CStr::from_ptr(kp_error()) }
            .to_string_lossy()
            .into_owned())
    }
}
// The single SDL context stays on the main thread. The bridge copies buffer data.
pub struct Console(PhantomData<Rc<()>>);
impl Console {
    pub fn check_size(&self, w: i32, h: i32, frame: &[u8]) {
        assert_eq!(frame.len(), FRAME);
        assert_eq!(unsafe { kp_test_size(w, h, frame.as_ptr()) }, 1);
    }
    pub fn open(full: bool) -> Result<Self, String> {
        let handle = Self(PhantomData);
        check(unsafe { kp_open(full as i32) })?;
        Ok(handle)
    }
    pub fn input(&self) -> i32 {
        unsafe { kp_input() }
    }
    pub fn draw(&self, frame: &[u8]) -> Result<(), String> {
        assert_eq!(frame.len(), FRAME);
        check(unsafe { kp_draw(frame.as_ptr()) })
    }
    pub fn push(&self, b: &[u8]) -> Result<(), String> {
        check(unsafe { kp_queue(b.as_ptr(), i32::try_from(b.len()).unwrap()) })
    }
    pub fn pending(&self) -> Result<usize, String> {
        let n = unsafe { kp_pending() };
        if n < 0 {
            Err("Falha ao consultar áudio".into())
        } else {
            Ok(n as usize)
        }
    }
    pub fn clear(&self) -> Result<(), String> {
        check(unsafe { kp_clear() })
    }
    pub fn pause(&self, b: bool) -> Result<(), String> {
        check(unsafe { kp_pause(b as i32) })
    }
    pub fn flush(&self) -> Result<(), String> {
        check(unsafe { kp_flush() })
    }
}
impl Drop for Console {
    fn drop(&mut self) {
        unsafe { kp_close() }
    }
}
extern "C" {
    fn kp_clock_minutes() -> i32;
}
pub fn clock_minutes() -> usize {
    unsafe { kp_clock_minutes() as usize }
}
