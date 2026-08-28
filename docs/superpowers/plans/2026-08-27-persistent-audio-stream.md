# Persistent Capture Audio Stream Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the Windows shared audio endpoint continuously ready while capture shortcuts are active, so the existing confirmation sounds play without wake-up delay on Bluetooth, notebook speakers, USB audio, monitors, and other default output devices.

**Architecture:** Add a focused native audio module backed by CPAL/WASAPI shared mode. A persistent output callback emits digital silence while idle and consumes a sequential queue of the existing sound profiles after successful captures; a supervisor owns the stream, restarts it after device invalidation, and follows the default output. `set_shortcuts_enabled` owns the runtime lifecycle, so shortcuts active means the audio stream is ready.

**Tech Stack:** Rust 1.96, Tauri 2.11, CPAL 0.18 with the Windows WASAPI backend, TypeScript/Vitest, NSIS.

**Spec:** `docs/superpowers/specs/2026-08-27-persistent-audio-stream-design.md`

## Global Constraints

- Preserve the exact audible frequency, gain, order, and duration values currently defined for `text`, `image`, `topic`, and `undo`.
- Keep shortcuts enabled by default through the existing `preferences.shortcutsEnabled` flow.
- Request sound only after a capture has been normalized and appended successfully.
- Use the Windows default output in shared mode; do not enable ASIO or exclusive mode.
- Keep the endpoint open only while shortcuts are active.
- Do not change system volume, mute state, Bluetooth profile, Auth, Supabase, Mercado Pago, or updater publication state.
- Preserve the existing untracked `media/` and `public/social/` directories.
- Generate preview installers with `npm run tauri:build:preview`; do not push or publish.

---

### Task 1: Checkpoint the verified sound and installer baseline

**Files:**
- Modify/commit: `src-tauri/src/lib.rs`
- Modify/commit: `src/App.tsx`
- Modify/commit: `src/lib/desktop.ts`
- Modify/commit: `src/lib/sounds.ts`
- Test/commit: `src/lib/sounds.test.ts`
- Modify/commit: `src-tauri/tauri.conf.json`
- Test/commit: `src/lib/updaterConfig.test.ts`

**Interfaces:**
- Consumes: current working-tree changes for distinct topic sound, 320 ms WAV fallback pre-roll, serialized `PlaySoundW`, and `PortugueseBR` NSIS configuration.
- Produces: a clean, reviewable baseline commit before the persistent stream refactor.

- [ ] **Step 1: Verify only the expected baseline files are included**

Run:

```powershell
git status --short
git diff --check
git diff -- src-tauri/src/lib.rs src/App.tsx src/lib/desktop.ts src/lib/sounds.ts src-tauri/tauri.conf.json src/lib/updaterConfig.test.ts
Get-Content -Raw src/lib/sounds.test.ts
```

Expected: only the listed application files plus the pre-existing untracked `media/` and `public/social/`; no Supabase, payment, secret, or release-workflow changes.

- [ ] **Step 2: Run the baseline regression tests**

Run:

```powershell
npx vitest run --pool forks --poolOptions.forks.singleFork src/lib/sounds.test.ts src/lib/updaterConfig.test.ts
cargo test --locked --manifest-path src-tauri/Cargo.toml sound_
```

Expected: all focused tests pass, including the current topic profile, endpoint pre-roll, and pt-BR installer contract.

- [ ] **Step 3: Commit the verified baseline without unrelated files**

```powershell
git add -- src-tauri/src/lib.rs src/App.tsx src/lib/desktop.ts src/lib/sounds.ts src/lib/sounds.test.ts src-tauri/tauri.conf.json src/lib/updaterConfig.test.ts
git commit -m "fix: harden capture sounds and localize installer"
```

Expected: `media/` and `public/social/` remain untracked and absent from the commit.

### Task 2: Extract immutable sound profiles and build a device-rate mixer

**Files:**
- Create: `src-tauri/src/audio_runtime.rs`
- Modify: `src-tauri/src/lib.rs:1-60`
- Modify: `src-tauri/src/lib.rs:1784-1894`
- Test: `src-tauri/src/audio_runtime.rs`

**Interfaces:**
- Consumes: existing tone tuples and WAV fallback behavior from `build_capture_sound`.
- Produces:
  - `pub(crate) enum CaptureSoundKind { Text, Image, Topic, Undo }`
  - `impl TryFrom<&str> for CaptureSoundKind`
  - `CaptureSoundKind::as_str(self) -> &'static str`
  - `pub(crate) struct ToneStep { frequency_hz: f32, duration_seconds: f32, gain: f32 }`
  - `pub(crate) fn sound_profile(kind: CaptureSoundKind) -> &'static [ToneStep]`
  - `pub(crate) struct CaptureSoundMixer`
  - `CaptureSoundMixer::new(sample_rate: u32, channels: u16) -> Self`
  - `CaptureSoundMixer::enqueue(&mut self, kind: CaptureSoundKind)`
  - `CaptureSoundMixer::fill_f32(&mut self, output: &mut [f32])`
  - `CaptureSoundMixer::queued_frames(&self) -> usize`

- [ ] **Step 1: Write failing profile and mixer tests**

Add under `#[cfg(test)] mod tests` in `audio_runtime.rs`:

```rust
#[test]
fn profiles_preserve_the_existing_native_sound_contract() {
    assert_eq!(
        sound_profile(CaptureSoundKind::Text),
        &[
            ToneStep::new(620.0, 0.07, 0.30),
            ToneStep::new(920.0, 0.06, 0.24),
        ]
    );
    assert_eq!(
        sound_profile(CaptureSoundKind::Image),
        &[
            ToneStep::new(880.0, 0.055, 0.35),
            ToneStep::new(1320.0, 0.06, 0.28),
        ]
    );
    assert_eq!(
        sound_profile(CaptureSoundKind::Topic),
        &[
            ToneStep::new(392.0, 0.07, 0.29),
            ToneStep::new(523.0, 0.07, 0.24),
            ToneStep::new(659.0, 0.09, 0.20),
        ]
    );
    assert_eq!(
        sound_profile(CaptureSoundKind::Undo),
        &[
            ToneStep::new(520.0, 0.04, 0.27),
            ToneStep::new(330.0, 0.05, 0.23),
            ToneStep::new(180.0, 0.075, 0.19),
        ]
    );
}

#[test]
fn mixer_outputs_digital_silence_while_idle() {
    let mut mixer = CaptureSoundMixer::new(48_000, 2);
    let mut output = vec![1.0; 960];
    mixer.fill_f32(&mut output);
    assert!(output.iter().all(|sample| *sample == 0.0));
}

#[test]
fn mixer_queues_confirmations_without_overlap() {
    let mut mixer = CaptureSoundMixer::new(48_000, 2);
    mixer.enqueue(CaptureSoundKind::Text);
    mixer.enqueue(CaptureSoundKind::Image);
    let expected_frames = mixer.queued_frames();
    let mut output = vec![0.0; expected_frames * 2];
    mixer.fill_f32(&mut output);
    assert_eq!(mixer.queued_frames(), 0);
    assert!(output.iter().any(|sample| *sample != 0.0));
}
```

- [ ] **Step 2: Run the new tests and verify RED**

Run:

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
```

Expected: compilation fails because `CaptureSoundKind`, `ToneStep`, and `CaptureSoundMixer` do not exist.

- [ ] **Step 3: Implement the pure profile and mixer**

Create the module with these core definitions:

```rust
use std::collections::VecDeque;

const GAP_SECONDS: f32 = 0.015;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CaptureSoundKind {
    Text,
    Image,
    Topic,
    Undo,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct ToneStep {
    pub frequency_hz: f32,
    pub duration_seconds: f32,
    pub gain: f32,
}

impl ToneStep {
    pub const fn new(frequency_hz: f32, duration_seconds: f32, gain: f32) -> Self {
        Self { frequency_hz, duration_seconds, gain }
    }
}

pub(crate) struct CaptureSoundMixer {
    sample_rate: u32,
    channels: u16,
    samples: VecDeque<f32>,
}
```

`enqueue` must synthesize the same sine wave, 6 ms fade-in, 12 ms fade-out, and 15 ms inter-tone gap used by the current WAV path. It must generate at the configured device sample rate and duplicate each frame across all output channels. `fill_f32` must pop queued samples and write `0.0` after the queue is empty.

- [ ] **Step 4: Make the WAV fallback consume the shared profile**

Add `mod audio_runtime;` in `lib.rs`, import `CaptureSoundKind` and `sound_profile`, and replace the local tone match with:

```rust
let kind = CaptureSoundKind::try_from(kind).unwrap_or(CaptureSoundKind::Text);
let tones = sound_profile(kind);
```

Keep the 320 ms pre-roll only in `build_capture_sound`; do not place it in `CaptureSoundMixer`.

- [ ] **Step 5: Run GREEN tests and existing sound regressions**

Run:

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
cargo test --locked --manifest-path src-tauri/Cargo.toml sound_
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
```

Expected: all tests pass and the four literal profile assertions remain unchanged.

- [ ] **Step 6: Commit the pure audio model**

```powershell
git add -- src-tauri/src/audio_runtime.rs src-tauri/src/lib.rs
git commit -m "refactor: centralize capture sound profiles"
```

### Task 3: Add the persistent WASAPI output adapter

**Files:**
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/Cargo.lock`
- Modify: `src-tauri/src/audio_runtime.rs`
- Test: `src-tauri/src/audio_runtime.rs`

**Interfaces:**
- Consumes: `CaptureSoundMixer` from Task 2.
- Produces:
  - `trait OutputBackend: Send + 'static`
  - `struct CpalOutputBackend`
  - `struct OpenOutput<S> { stream: S, sample_rate: u32, channels: u16 }`
  - `CpalOutputBackend::open(mixer, on_error) -> Result<OpenOutput<cpal::Stream>, String>`

- [ ] **Step 1: Write failing sample-format callback tests**

Add tests that exercise the project-owned conversion boundary:

```rust
#[test]
fn output_writer_converts_f32_samples_without_changing_silence_or_polarity() {
    let input = [-1.0_f32, 0.0, 1.0];
    let mut i16_output = [0_i16; 3];
    write_converted_samples(&input, &mut i16_output);
    assert_eq!(i16_output, [i16::MIN, 0, i16::MAX]);
}

#[test]
fn default_output_config_requires_at_least_one_channel_and_positive_rate() {
    assert!(validate_output_config(0, 48_000).is_err());
    assert!(validate_output_config(2, 0).is_err());
    assert!(validate_output_config(2, 48_000).is_ok());
}
```

- [ ] **Step 2: Run tests and verify RED**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
```

Expected: compilation fails because `write_converted_samples` and `validate_output_config` are missing.

- [ ] **Step 3: Add CPAL without ASIO**

Add to `[dependencies]`:

```toml
cpal = "0.18.2"
```

Run:

```powershell
cargo check --locked --manifest-path src-tauri/Cargo.toml
```

If `--locked` reports that the lock file needs updating, run `cargo check --manifest-path src-tauri/Cargo.toml` once, inspect the `Cargo.lock` diff to confirm only CPAL and transitive audio dependencies were added, then resume all later commands with `--locked`.

- [ ] **Step 4: Implement the CPAL adapter**

Use the default host and default output only:

```rust
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

let host = cpal::default_host();
let device = host
    .default_output_device()
    .ok_or_else(|| "Nenhum dispositivo de audio disponivel".to_string())?;
let supported = device
    .default_output_config()
    .map_err(|error| format!("Nao foi possivel consultar a saida de audio: {error}"))?;
let sample_rate = supported.sample_rate();
let channels = supported.channels();
validate_output_config(channels, sample_rate)?;
```

Build a typed output stream for every `SampleFormat` supported by the selected CPAL version. Each callback must lock the mixer briefly, fill a temporary `f32` buffer, convert into the device buffer, and fall back to digital silence if the mixer lock is poisoned or temporarily unavailable. Call `stream.play()` before returning success.

The error callback must send a rebuild signal; it must not panic or perform stream reconstruction on CPAL's callback thread.

- [ ] **Step 5: Run GREEN tests, dependency audit, and Windows compile**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
cargo tree --manifest-path src-tauri/Cargo.toml -i cpal
cargo check --locked --manifest-path src-tauri/Cargo.toml --all-targets
```

Expected: tests pass; CPAL is present once; no ASIO SDK, JACK, microphone, or capture-only dependency is enabled.

- [ ] **Step 6: Commit the output adapter**

```powershell
git add -- src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/audio_runtime.rs
git commit -m "feat: add shared Windows audio output"
```

### Task 4: Implement the persistent runtime supervisor and recovery

**Files:**
- Modify: `src-tauri/src/audio_runtime.rs`
- Test: `src-tauri/src/audio_runtime.rs`

**Interfaces:**
- Consumes: `OutputBackend`, `CpalOutputBackend`, and `CaptureSoundMixer`.
- Produces:
  - `pub(crate) struct AudioRuntime`
  - `AudioRuntime::new() -> Self`
  - `AudioRuntime::with_backend<B: OutputBackend>(backend: B) -> Self` for module tests
  - `AudioRuntime::start(&self, timeout: Duration) -> Result<(), String>`
  - `AudioRuntime::enqueue(&self, kind: CaptureSoundKind) -> Result<(), String>`
  - `AudioRuntime::stop(&self) -> Result<(), String>`
  - `AudioRuntime::snapshot(&self) -> AudioRuntimeSnapshot`
  - `pub(crate) enum AudioRuntimeState { Stopped, Starting, Ready, Reconnecting, Failed }`
  - `struct PendingSound` with `new(kind, queued_at)` and `take_if_fresh(now)`

- [ ] **Step 1: Write failing lifecycle tests with a fake backend**

Implement the fake only inside the test module and assert project behavior, not CPAL internals:

```rust
#[test]
fn runtime_keeps_the_output_open_until_shortcuts_stop() {
    let backend = FakeBackend::succeeds();
    let runtime = AudioRuntime::with_backend(backend.clone());
    runtime.start(Duration::from_secs(1)).unwrap();
    assert_eq!(runtime.snapshot().state, AudioRuntimeState::Ready);
    assert_eq!(backend.open_count(), 1);
    runtime.stop().unwrap();
    assert_eq!(runtime.snapshot().state, AudioRuntimeState::Stopped);
    assert_eq!(backend.drop_count(), 1);
}

#[test]
fn runtime_rebuilds_an_invalidated_default_output() {
    let backend = FakeBackend::succeeds();
    let runtime = AudioRuntime::with_backend(backend.clone());
    runtime.start(Duration::from_secs(1)).unwrap();
    backend.invalidate_current_stream();
    assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
    assert_eq!(runtime.snapshot().state, AudioRuntimeState::Ready);
}

#[test]
fn runtime_refuses_to_report_ready_when_no_output_can_open() {
    let backend = FakeBackend::fails_with("device unavailable");
    let runtime = AudioRuntime::with_backend(backend);
    let error = runtime.start(Duration::from_millis(200)).unwrap_err();
    assert!(error.contains("device unavailable"));
    assert_eq!(runtime.snapshot().state, AudioRuntimeState::Failed);
}
```

- [ ] **Step 2: Run lifecycle tests and verify RED**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests::runtime_
```

Expected: compilation fails because `AudioRuntime`, lifecycle states, and backend injection do not exist.

- [ ] **Step 3: Implement the supervisor thread and command protocol**

Use these commands and state:

```rust
enum AudioCommand {
    Start(std::sync::mpsc::SyncSender<Result<(), String>>),
    Enqueue(CaptureSoundKind, std::sync::mpsc::SyncSender<Result<(), String>>),
    Stop(std::sync::mpsc::SyncSender<Result<(), String>>),
    Rebuild,
    Shutdown,
}

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AudioRuntimeState {
    Stopped,
    Starting,
    Ready,
    Reconnecting,
    Failed,
}
```

The worker owns the CPAL stream. `Start` is idempotent and replies only after `stream.play()` succeeds. `Enqueue` adds one complete profile to the current mixer. `Stop` drops the stream and clears pending samples. `Rebuild` drops the invalid stream and reopens the current default output while desired state remains active.

Retry delays must be a finite sequence `[100 ms, 250 ms, 500 ms, 1 s, 2 s]`, capped at 2 seconds. The loop continues at the cap while shortcuts remain active. `Shutdown` stops retries and exits the worker.

- [ ] **Step 4: Add a bounded pending-sound contract**

Store the enqueue timestamp with each pending kind. Replay it after a device rebuild only when it is at most two seconds old; discard older confirmations so they cannot sound long after their capture.

Add and pass this test:

```rust
#[test]
fn stale_confirmation_is_not_replayed_after_a_long_reconnect() {
    let mut pending = PendingSound::new(CaptureSoundKind::Text, Instant::now());
    assert!(pending.take_if_fresh(Instant::now() + Duration::from_secs(3)).is_none());
}
```

- [ ] **Step 5: Run GREEN lifecycle and mixer tests**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
```

Expected: all runtime, profile, mixer, retry, and stale-event tests pass without real audio hardware.

- [ ] **Step 6: Commit the runtime supervisor**

```powershell
git add -- src-tauri/src/audio_runtime.rs
git commit -m "feat: keep capture audio endpoint ready"
```

### Task 5: Bind the audio runtime to shortcut activation and successful captures

**Files:**
- Modify: `src-tauri/src/lib.rs:58-113`
- Modify: `src-tauri/src/lib.rs:1653-1708`
- Modify: `src-tauri/src/lib.rs:1858-1894`
- Test: `src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: `AudioRuntime::{start, enqueue, stop}` and `CaptureSoundKind::try_from`.
- Produces:
  - `trait AudioControl` implemented by `AudioRuntime`
  - `prepare_shortcut_audio(audio: &impl AudioControl, enabled: bool, was_enabled: bool) -> Result<(), String>`
  - active shortcuts imply a ready persistent stream
  - `play_capture_sound` queues the existing confirmation and uses `PlaySoundW` only as fallback

- [ ] **Step 1: Write failing lifecycle-policy tests**

Extract a small policy function driven by an `AudioControl` trait so the tests can use a fake:

```rust
#[test]
fn enabling_shortcuts_requires_audio_to_be_ready_first() {
    let audio = FakeAudioControl::start_failure("no output");
    let error = prepare_shortcut_audio(&audio, true, false).unwrap_err();
    assert!(error.contains("no output"));
    assert_eq!(audio.start_calls(), 1);
    assert_eq!(audio.stop_calls(), 0);
}

#[test]
fn disabling_shortcuts_releases_the_persistent_stream() {
    let audio = FakeAudioControl::ready();
    prepare_shortcut_audio(&audio, false, true).unwrap();
    assert_eq!(audio.stop_calls(), 1);
}
```

- [ ] **Step 2: Run the policy tests and verify RED**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml prepare_shortcut_audio
```

Expected: compilation fails because `AudioControl` and `prepare_shortcut_audio` are missing.

- [ ] **Step 3: Add `AudioRuntime` to `AppState`**

```rust
struct AppState {
    shortcuts_enabled: Mutex<bool>,
    capture_background: Mutex<Option<CapturedImage>>,
    main_hidden_for_capture: Mutex<bool>,
    text_capture_window: Mutex<Option<isize>>,
    text_capture_in_progress: Mutex<bool>,
    shortcut_settings: Mutex<ShortcutConfig>,
    audio_runtime: audio_runtime::AudioRuntime,
}
```

Initialize it with `AudioRuntime::new()` in `Default`.

- [ ] **Step 4: Make shortcut activation transactional with audio readiness**

Before registering shortcuts on an enable transition, call `audio_runtime.start(Duration::from_secs(2))`. If shortcut registration fails, stop a runtime started by this transition before returning the registration error. On disable, unregister shortcuts first and then call `audio_runtime.stop()`.

Repeated `set_shortcuts_enabled(true, ...)` calls used by preference updates must reuse the ready stream. The existing frontend auto-start remains unchanged and therefore starts both shortcuts and audio by default.

- [ ] **Step 5: Route native confirmations to the persistent queue**

Replace the primary `PlaySoundW` call with:

```rust
let sound_kind = CaptureSoundKind::try_from(kind.as_str())?;
if let Some(state) = window.try_state::<AppState>() {
    if state.audio_runtime.enqueue(sound_kind).is_ok() {
        return Ok(());
    }
}
tauri::async_runtime::spawn_blocking(move || play_capture_sound_blocking(sound_kind.as_str()))
    .await
    .map_err(|error| format!("Falha ao executar o som de contingencia: {error}"))?
```

Keep `appendTextBlock`, `appendImageBlock`, and `appendTopicBlock` unchanged so invalid or failed captures still return before calling `playRequiredCaptureSound`.

- [ ] **Step 6: Run GREEN policy, sound, and frontend tests**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml prepare_shortcut_audio
cargo test --locked --manifest-path src-tauri/Cargo.toml sound_
npx vitest run --pool forks --poolOptions.forks.singleFork src/lib/sounds.test.ts
```

Expected: lifecycle and sound tests pass; the existing WebAudio fallback test still passes.

- [ ] **Step 7: Commit the Tauri integration**

```powershell
git add -- src-tauri/src/lib.rs
git commit -m "feat: bind audio readiness to capture shortcuts"
```

### Task 6: Add privacy-safe audio diagnostics

**Files:**
- Modify: `src-tauri/src/audio_runtime.rs`
- Modify: `src-tauri/src/lib.rs:267-308`
- Modify: `src-tauri/src/lib.rs:718-759`
- Modify: `src-tauri/src/lib.rs:2467-2491`
- Test: `src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: `AudioRuntime::snapshot()`.
- Produces: `DiagnosticAudio` containing only state, backend, reconnect count, and a normalized error code.

- [ ] **Step 1: Write a failing diagnostic privacy test**

Extend the existing diagnostic test with a fixture:

```rust
let audio = AudioRuntimeSnapshot {
    state: AudioRuntimeState::Reconnecting,
    backend: "wasapi_shared",
    reconnect_count: 2,
    last_error: Some(AudioRuntimeErrorCode::DeviceInvalidated),
};
let report = build_diagnostic_report(&connection, database_path, audio).unwrap();
let json = serde_json::to_string(&report).unwrap();
assert!(json.contains("\"backend\":\"wasapi_shared\""));
assert!(json.contains("\"reconnectCount\":2"));
assert!(!json.contains("Headphones"));
assert!(!json.contains("Bluetooth device name"));
```

- [ ] **Step 2: Run the diagnostic test and verify RED**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml diagnostic_report_contains_metadata_but_no_document_content_or_personal_path
```

Expected: compilation fails because the diagnostic audio types and parameter do not exist.

- [ ] **Step 3: Add the diagnostic contract**

```rust
#[derive(Debug, Serialize)]
struct DiagnosticAudio {
    state: AudioRuntimeState,
    backend: &'static str,
    #[serde(rename = "reconnectCount")]
    reconnect_count: u32,
    #[serde(rename = "lastError")]
    last_error: Option<AudioRuntimeErrorCode>,
}
```

Add `audio: DiagnosticAudio` to `DiagnosticReport`, bump `report_schema_version` from `1` to `2`, and pass `state.audio_runtime.snapshot()` from `export_diagnostic_report`. Do not include endpoint names, Bluetooth addresses, driver paths, document content, or user paths.

- [ ] **Step 4: Run GREEN diagnostics and full Rust tests**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml diagnostic_report_contains_metadata_but_no_document_content_or_personal_path
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Expected: all tests pass and the diagnostic remains privacy-minimized.

- [ ] **Step 5: Commit diagnostics**

```powershell
git add -- src-tauri/src/audio_runtime.rs src-tauri/src/lib.rs
git commit -m "feat: report capture audio runtime health"
```

### Task 7: Verify the complete application and create the pt-BR preview setup

**Files:**
- Verify: `package.json`
- Verify: `src-tauri/Cargo.toml`
- Verify: `src-tauri/Cargo.lock`
- Verify: `src-tauri/tauri.conf.json`
- Produce: `src-tauri/target/release/bundle/nsis/ResumoSelect_0.5.0-beta.10_x64-setup.exe`

**Interfaces:**
- Consumes: all implementation tasks.
- Produces: a validated local installer for hardware testing; no updater artifact and no push.

- [ ] **Step 1: Run the full automated verification**

```powershell
npm run version:check
npm run lint
npx vitest run --pool forks --poolOptions.forks.singleFork
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
git diff --check
```

Expected: all commands exit `0`; frontend and Rust test totals contain zero failures.

- [ ] **Step 2: Build the local Portuguese-Brazil preview installer**

```powershell
npm run tauri:build:preview
```

Expected: one NSIS `.exe` under `src-tauri/target/release/bundle/nsis/`; `createUpdaterArtifacts` remains `false`; installer language remains `PortugueseBR` with no selector.

- [ ] **Step 3: Record exact artifact evidence**

```powershell
$setupPath = 'C:\Users\Usuario\Documents\resumoselect\src-tauri\target\release\bundle\nsis\ResumoSelect_0.5.0-beta.10_x64-setup.exe'
Get-Item -LiteralPath $setupPath | Format-List FullName,Length,LastWriteTime
Get-FileHash -Algorithm SHA256 -LiteralPath $setupPath
Get-Content -Raw src-tauri/tauri.preview.conf.json
```

Expected: fresh timestamp, nonzero size, SHA-256, and `"createUpdaterArtifacts": false`.

- [ ] **Step 4: Execute the manual output matrix**

Install the preview and test in this order:

1. notebook speaker, no other audio playing: wait 15 seconds, capture text with `Alt + A`;
2. Bluetooth connected, Media Player closed: wait 30 seconds, capture text and image;
3. Bluetooth connected, Media Player paused: wait 30 seconds, capture text and image;
4. Bluetooth with music playing: capture text, topic, and image;
5. switch default output from Bluetooth to notebook speaker while ResumeSelect remains open, then capture;
6. disconnect and reconnect Bluetooth, wait until Windows marks it connected, then capture;
7. attempt an empty text capture and cancel an image capture; confirm no sound is emitted;
8. pause shortcuts; confirm the persistent stream is released and no shortcuts capture.

Record any failure with timestamp, selected Windows output, shortcut, whether the capture entered the document, and whether the alert was absent or delayed.

- [ ] **Step 5: Commit final verification-related source changes**

If formatting or lockfile normalization changed tracked files during verification, stage only those expected files and commit:

```powershell
git add -- src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/audio_runtime.rs src-tauri/src/lib.rs
git commit -m "test: verify persistent capture audio runtime"
```

Do not add the generated installer, `media/`, or `public/social/`. Do not push or publish.

### Task 8: Detect silent changes to the Windows default output

**Files:**
- Modify: `src-tauri/src/audio_runtime.rs`
- Test: `src-tauri/src/audio_runtime.rs`

**Interfaces:**
- Consumes: the Task 4 supervisor, Task 3 `OutputBackend`, and the current CPAL default-output adapter.
- Produces:
  - `OpenOutput<S> { stream: S, sample_rate: u32, channels: u16, device_id: String }`
  - `OutputBackend::current_default_output_id(&mut self) -> Result<Option<String>, String>`
  - `CpalOutputBackend::current_default_output_id()` based on `default_output_device().id().to_string()`

- [ ] **Step 1: Write the failing silent-output-switch test**

Extend the existing fake backend only inside the test module with a mutable default-device identity and add:

```rust
#[test]
fn runtime_rebuilds_when_default_output_changes_without_stream_error() {
    let backend = FakeBackend::succeeds();
    let runtime = AudioRuntime::with_backend(backend.clone());
    runtime.start(Duration::from_secs(1)).unwrap();
    let initial_device = backend.current_open_device_id();

    backend.set_default_device("wasapi:computer-speakers");

    assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
    assert!(wait_for_state(
        &runtime,
        AudioRuntimeState::Ready,
        Duration::from_secs(1)
    ));
    assert_ne!(backend.current_open_device_id(), initial_device);
}
```

The fake must not invoke the stream error callback in this test; the only trigger is the changed default-device identity.

- [ ] **Step 2: Run the test and verify RED**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml runtime_rebuilds_when_default_output_changes_without_stream_error
```

Expected: the test compiles with the fake identity helpers but fails because the current supervisor blocks on `recv()` and never polls the default output.

- [ ] **Step 3: Track the active output identity**

Add `device_id` to `OpenOutput`, populate it from CPAL's `DeviceTrait::id()`, and make the fake backend return its current identity when opening. Store the identity beside the worker's active stream; do not include it in `AudioRuntimeSnapshot` or diagnostics.

- [ ] **Step 4: Poll the default output while the stream is active**

When `desired_active && stream.is_some()`, replace the indefinite `command_rx.recv()` wait with `recv_timeout(Duration::from_millis(250))`. On timeout, call `current_default_output_id()` and enqueue `AudioCommand::Rebuild` when the identity differs from the active one or no default output exists. Ignore a transient identity-query error and let the existing stream-error recovery handle it.

Before directly enqueuing a sound, perform the same identity comparison. If the default changed, put the fresh `PendingSound` in the bounded pending slot and enqueue `Rebuild` before acknowledging the command, so the first capture after an immediate output switch follows the new device.

- [ ] **Step 5: Run GREEN and regression checks**

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml runtime_rebuilds_when_default_output_changes_without_stream_error
cargo test --locked --manifest-path src-tauri/Cargo.toml audio_runtime::tests
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
```

Expected: the new test and the complete Rust suite pass; the sound profiles, queue semantics, reconnection behavior, and diagnostics remain unchanged.

- [ ] **Step 6: Commit the silent-output recovery**

```powershell
git add -- src-tauri/src/audio_runtime.rs
git commit -m "fix: detect default audio output changes"
```

### Task 9: Rebuild the final preview after default-output recovery

**Files:**
- Verify: `package.json`
- Verify: `src-tauri/Cargo.toml`
- Verify: `src-tauri/Cargo.lock`
- Verify: `src-tauri/tauri.conf.json`
- Produce: `src-tauri/target/release/bundle/nsis/ResumoSelect_0.5.0-beta.10_x64-setup.exe`

**Interfaces:**
- Consumes: Task 8's generation-guarded default-output polling and all previously reviewed commits.
- Produces: a fresh local installer that includes automatic Bluetooth-to-notebook output recovery; no updater artifact, push, or publication.

- [ ] **Step 1: Run complete automated verification after Task 8**

```powershell
npm run version:check
npm run lint
npx vitest run --pool forks --poolOptions.forks.singleFork
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
git diff --check
```

Expected: every command exits `0`; no tracked source changes are produced by verification.

- [ ] **Step 2: Generate the post-fix pt-BR preview installer**

```powershell
npm run tauri:build:preview
```

Expected: Tauri compiles the default-output recovery into the x64 NSIS setup; the merged preview config keeps `createUpdaterArtifacts: false` and the release config keeps `PortugueseBR` with no language selector.

- [ ] **Step 3: Record the artifact evidence**

```powershell
$setupPath = 'C:\Users\Usuario\Documents\resumoselect\src-tauri\target\release\bundle\nsis\ResumoSelect_0.5.0-beta.10_x64-setup.exe'
$setup = Get-Item -LiteralPath $setupPath
Write-Output ("path=" + $setup.FullName)
Write-Output ("length=" + $setup.Length)
Write-Output ("lastWriteTime=" + $setup.LastWriteTime.ToString('o'))
Write-Output ("sha256=" + (Get-FileHash -Algorithm SHA256 -LiteralPath $setupPath).Hash)
Get-Content -Raw src-tauri/tauri.conf.json
Get-Content -Raw src-tauri/tauri.preview.conf.json
```

Expected: fresh nonzero installer, SHA-256, `languages: ["PortugueseBR"]`, `displayLanguageSelector: false`, and preview `createUpdaterArtifacts: false`.

- [ ] **Step 4: Hand the post-fix setup to the user for the real output-switch matrix**

Install this exact setup and test Bluetooth idle, Bluetooth with Media Player paused, Bluetooth with music playing, notebook speakers, switching Bluetooth → notebook while the app stays open, switching notebook → Bluetooth, and disconnect/reconnect. Confirm a successful capture produces one sound on the active output and failed/cancelled captures remain silent.

- [ ] **Step 5: Commit only any verification normalization**

If verification changed only expected lockfile or formatting content, stage those exact files; otherwise create no commit. Never stage the generated installer, `media/`, or `public/social/`, and never push.
