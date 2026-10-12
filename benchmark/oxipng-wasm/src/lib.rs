use std::cell::RefCell;

thread_local! {
    static RESULT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// The caller must pass a pointer returned by alloc with its original length.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// Returns 0 on success; otherwise RESULT contains a UTF-8 error message.
#[no_mangle]
pub unsafe extern "C" fn optimize(ptr: *const u8, len: usize, level: u8) -> u32 {
    let result = if level > 6 {
        Err("preset must be between 0 and 6".to_owned())
    } else {
        oxipng::optimize_from_memory(
            std::slice::from_raw_parts(ptr, len),
            &oxipng::Options::from_preset(level),
        )
        .map_err(|error| error.to_string())
    };
    let (status, bytes) = match result {
        Ok(bytes) => (0, bytes),
        Err(error) => (1, error.into_bytes()),
    };
    RESULT.with(|slot| *slot.borrow_mut() = bytes);
    status
}

#[no_mangle]
pub extern "C" fn result_ptr() -> *const u8 {
    RESULT.with(|slot| slot.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn result_len() -> usize {
    RESULT.with(|slot| slot.borrow().len())
}
