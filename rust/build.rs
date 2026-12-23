use std::{env, process::Command};
fn main() {
    let dir = env::var("SDL_PREFIX").unwrap_or_else(|_| "/opt/kp-sdl".into());
    let obj = format!("{}/sdl.o", env::var("OUT_DIR").unwrap());
    assert!(Command::new(env::var("CC").unwrap_or_else(|_| "cc".into()))
        .args([
            "-std=c11",
            "-O2",
            "-Wall",
            "-Werror",
            "-fPIC",
            "-c",
            "src/platform/sdl.c",
            "-o",
            &obj
        ])
        .arg(format!("-I{dir}/include"))
        .status()
        .unwrap()
        .success());
    println!("cargo:rustc-link-search=native={dir}/lib");
    println!("cargo:rustc-link-arg={obj}");
    println!("cargo:rustc-link-arg=-lSDL3");
    println!("cargo:rerun-if-env-changed=SDL_PREFIX");
    println!("cargo:rerun-if-changed=src/platform/sdl.c");
}
