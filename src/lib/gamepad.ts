import { useEffect, useRef } from 'react';

const REPEAT_DELAY_MS = 380;
const REPEAT_INTERVAL_MS = 120;
const AXIS_DEADZONE = 0.48;

/**
 * Maps standard browser Gamepad API buttons/axes (including R36S/ArkOS/dArkOS
 * Linux hid-gamepad layouts) to K Player Rust logical button codes:
 *   1 = Up, 2 = Down, 3 = Left, 4 = Right
 *   5 = Confirm (B in R36S / physical east-or-south depending on swap)
 *   6 = Back    (A)
 *   7 = START   (Pause / Resume)
 *   8 = SELECT  (Options / Invert A/B)
 *   9 = L1      (Prev / Page -5)
 *  10 = R1      (Next / Page +5)
 *  11 = Escape  (L3+R3 chord or Guide/Home)
 *  12 = X       (Favorite)
 *  13 = Y       (Queue / Stop)
 */
function readRawActions(gp: Gamepad): number[] {
  const b = gp.buttons;
  const pressed = (i: number) => Boolean(b[i]?.pressed);
  const actions: number[] = [];

  const axX = gp.axes[0] ?? 0;
  const axY = gp.axes[1] ?? 0;

  // D-pad buttons (standard mapping 12..15) + left analog stick fallback
  const up = pressed(12) || axY < -AXIS_DEADZONE;
  const down = pressed(13) || axY > AXIS_DEADZONE;
  const left = pressed(14) || axX < -AXIS_DEADZONE;
  const right = pressed(15) || axX > AXIS_DEADZONE;

  if (up) actions.push(1);
  if (down) actions.push(2);
  if (left) actions.push(3);
  if (right) actions.push(4);

  // Face buttons (W3C standard: 0=bottom, 1=right, 2=left, 3=top)
  // On R36S (Nintendo layout): bottom=B(confirm=5), right=A(back=6), left=Y(13), top=X(12)
  if (pressed(0)) actions.push(5);
  if (pressed(1)) actions.push(6);
  if (pressed(3)) actions.push(12);
  if (pressed(2)) actions.push(13);

  // Shoulders & system
  if (pressed(4)) actions.push(9);
  if (pressed(5)) actions.push(10);
  if (pressed(9)) actions.push(7);
  if (pressed(8)) actions.push(8);

  // Safe exit chord: L3 (10) + R3 (11) or Guide (16)
  if ((pressed(10) && pressed(11)) || pressed(16)) {
    actions.push(11);
  }

  return actions;
}

export function useGamepad(
  onButton: (rawKey: number) => void,
  onConnectionChange?: (connected: boolean, name?: string) => void
) {
  const onButtonRef = useRef(onButton);
  const onConnRef = useRef(onConnectionChange);
  onButtonRef.current = onButton;
  onConnRef.current = onConnectionChange;

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }

    let raf = 0;
    const heldSince = new Map<number, number>();
    const lastFired = new Map<number, number>();

    const onConnected = (e: GamepadEvent) => {
      onConnRef.current?.(true, e.gamepad.id);
    };
    const onDisconnected = () => {
      heldSince.clear();
      lastFired.clear();
      const anyActive = Array.from(navigator.getGamepads()).some(Boolean);
      onConnRef.current?.(anyActive);
    };

    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);

    const poll = (now: number) => {
      const pads = navigator.getGamepads();
      const activeThisFrame = new Set<number>();

      for (let p = 0; p < pads.length; p++) {
        const gp = pads[p];
        if (!gp || !gp.connected) continue;
        const actions = readRawActions(gp);
        for (const action of actions) {
          activeThisFrame.add(action);
        }
      }

      // Release keys no longer held
      for (const key of Array.from(heldSince.keys())) {
        if (!activeThisFrame.has(key)) {
          heldSince.delete(key);
          lastFired.delete(key);
        }
      }

      // Dispatch new presses + controlled repeat for navigation keys (1..4, 9, 10)
      for (const action of activeThisFrame) {
        const start = heldSince.get(action);
        if (start === undefined) {
          heldSince.set(action, now);
          lastFired.set(action, now);
          onButtonRef.current(action);
        } else if (action <= 4 || action === 9 || action === 10) {
          const prev = lastFired.get(action) ?? start;
          if (now - start >= REPEAT_DELAY_MS && now - prev >= REPEAT_INTERVAL_MS) {
            lastFired.set(action, now);
            onButtonRef.current(action);
          }
        }
      }

      raf = window.requestAnimationFrame(poll);
    };

    raf = window.requestAnimationFrame(poll);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
    };
  }, []);
}
