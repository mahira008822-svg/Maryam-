export type RunnerMode = 'idle' | 'running' | 'reacting';

export interface RunnerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RunnerViewport {
  width: number;
  height: number;
}

export interface RunnerPoint {
  x: number;
  y: number;
}

export interface RunnerMotionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingAngle: number;
  stridePhase: number;
  mode: RunnerMode;
  reactionTimer: number;
  idleTime: number;
}

export interface CharacterLimbPose {
  leftLegRotX: number;
  rightLegRotX: number;
  leftArmRotX: number;
  rightArmRotX: number;
  leftArmRotZ: number;
  rightArmRotZ: number;
  bagSwingZ: number;
  bagSwingX: number;
  torsoPitchX: number;
  headNodX: number;
  bobY: number;
  shadowScale: number;
  shadowOpacity: number;
}

const REACTION_DURATION = 1.5;

function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function computeTargetAnchor(
  rect: RunnerRect,
  viewport: RunnerViewport,
  mascotSize: number,
  preferCenter = false
): RunnerPoint {
  const half = mascotSize * 0.5;
  const minX = half + 8;
  const maxX = Math.max(minX, viewport.width - half - 8);
  const minY = half + 12;
  const maxY = Math.max(minY, viewport.height - half - 12);

  const centerX = rect.left + rect.width * 0.5;
  const centerY = rect.top + rect.height * 0.5;

  if (preferCenter) {
    return {
      x: clamp(centerX, minX, maxX),
      y: clamp(centerY, minY, maxY),
    };
  }

  // Stand beside the clicked control without covering its label
  const gap = Math.round(mascotSize * 0.36);
  const leftCandidate = rect.left - gap;
  const rightCandidate = rect.left + rect.width + gap;

  let anchorX: number;
  let anchorY = centerY - mascotSize * 0.08;

  if (rect.width > viewport.width * 0.62) {
    // Wide card/section or full-width mobile CTA: stand near its upper-right edge
    anchorX = rect.left + rect.width - half * 0.7;
    anchorY = rect.top - gap * 0.55;
  } else if (leftCandidate >= minX) {
    anchorX = leftCandidate;
  } else if (rightCandidate <= maxX) {
    anchorX = rightCandidate;
  } else {
    anchorX = centerX;
    anchorY = rect.top - gap;
  }

  return {
    x: clamp(anchorX, minX, maxX),
    y: clamp(anchorY, minY, maxY),
  };
}

export function stepRunnerMotion(
  state: RunnerMotionState,
  target: RunnerPoint,
  dt: number
): RunnerMotionState {
  const safeDt = clamp(dt, 0.001, 0.05);
  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 4) {
    // Smooth exponential approach bounded between brisk jog and quick sprint
    const damping = 1 - Math.exp(-8.5 * safeDt);
    let stepDist = dist * damping;
    const minStep = Math.min(dist, 260 * safeDt);
    const maxStep = 1050 * safeDt;
    stepDist = clamp(stepDist, minStep, maxStep);

    const nx = dx / dist;
    const ny = dy / dist;
    const nextX = state.x + nx * stepDist;
    const nextY = state.y + ny * stepDist;
    const vx = (nextX - state.x) / safeDt;
    const vy = (nextY - state.y) / safeDt;
    const speed = Math.hypot(vx, vy);

    // Angle 3D body toward travel direction while keeping a readable 3/4 view
    const desiredFacing = clamp(Math.atan2(dx, 110), -1.18, 1.18);
    const facingAngle = lerpAngle(
      state.facingAngle,
      desiredFacing,
      1 - Math.exp(-12 * safeDt)
    );

    const strideRate = 10 + Math.min(8, speed * 0.015);
    return {
      x: nextX,
      y: nextY,
      vx,
      vy,
      facingAngle,
      stridePhase: state.stridePhase + safeDt * strideRate,
      mode: 'running',
      reactionTimer: REACTION_DURATION,
      idleTime: 0,
    };
  }

  // Arrived at target
  const facingAngle = lerpAngle(
    state.facingAngle,
    0.18,
    1 - Math.exp(-9 * safeDt)
  );

  if (state.mode === 'running') {
    return {
      x: target.x,
      y: target.y,
      vx: 0,
      vy: 0,
      facingAngle,
      stridePhase: 0,
      mode: 'reacting',
      reactionTimer: REACTION_DURATION,
      idleTime: 0,
    };
  }

  if (state.mode === 'reacting') {
    const remaining = Math.max(0, state.reactionTimer - safeDt);
    return {
      x: target.x,
      y: target.y,
      vx: 0,
      vy: 0,
      facingAngle,
      stridePhase: 0,
      mode: remaining > 0 ? 'reacting' : 'idle',
      reactionTimer: remaining,
      idleTime: remaining > 0 ? 0 : safeDt,
    };
  }

  return {
    x: target.x,
    y: target.y,
    vx: 0,
    vy: 0,
    facingAngle,
    stridePhase: 0,
    mode: 'idle',
    reactionTimer: 0,
    idleTime: state.idleTime + safeDt,
  };
}

export function computeLimbPose(
  mode: RunnerMode,
  stridePhase: number,
  reactionTimer: number,
  idleTime: number
): CharacterLimbPose {
  if (mode === 'running') {
    const legSwing = Math.sin(stridePhase) * 0.92;
    const armSwing = Math.sin(stridePhase) * 0.85;
    const bounce = Math.abs(Math.sin(stridePhase)) * 0.14;

    return {
      leftLegRotX: legSwing,
      rightLegRotX: -legSwing,
      // Opposite arm to leg for authentic human running stride
      leftArmRotX: -armSwing,
      rightArmRotX: armSwing * 0.75,
      leftArmRotZ: 0.18,
      rightArmRotZ: -0.22,
      bagSwingZ: -0.15 + Math.cos(stridePhase) * 0.24,
      bagSwingX: -armSwing * 0.35,
      torsoPitchX: 0.22,
      headNodX: -0.08 + Math.sin(stridePhase * 2) * 0.05,
      bobY: bounce,
      shadowScale: 1.0 - bounce * 1.15,
      shadowOpacity: 0.42 - bounce * 0.8,
    };
  }

  if (mode === 'reacting') {
    const progress = 1 - clamp(reactionTimer / REACTION_DURATION, 0, 1);
    const hop = Math.max(0, Math.sin(progress * Math.PI * 2)) * 0.22;
    const wave = Math.sin(progress * Math.PI * 5) * 0.32;

    return {
      leftLegRotX: -hop * 0.45,
      rightLegRotX: -hop * 0.45,
      leftArmRotX: -0.35,
      rightArmRotX: 0.15,
      leftArmRotZ: 2.25 + wave, // Cheerful overhead wave
      rightArmRotZ: -0.28,
      bagSwingZ: -0.08 + wave * 0.15,
      bagSwingX: 0.05,
      torsoPitchX: -0.05,
      headNodX: Math.sin(progress * Math.PI * 3) * 0.1,
      bobY: hop,
      shadowScale: 1.0 - hop * 1.2,
      shadowOpacity: 0.44 - hop * 0.9,
    };
  }

  // Friendly breathing idle pose
  const breath = (Math.sin(idleTime * 2.6) + 1) * 0.5;
  const gentleWave = Math.sin(idleTime * 3.4) * 0.16;
  return {
    leftLegRotX: 0,
    rightLegRotX: 0,
    leftArmRotX: -0.1,
    rightArmRotX: 0.08,
    leftArmRotZ: 0.45 + gentleWave,
    rightArmRotZ: -0.2,
    bagSwingZ: -0.06,
    bagSwingX: 0,
    torsoPitchX: 0.02,
    headNodX: Math.sin(idleTime * 1.8) * 0.04,
    bobY: breath * 0.03,
    shadowScale: 1.0 - breath * 0.04,
    shadowOpacity: 0.44,
  };
}

export function getActionReactionCopy(rawLabel: string): string {
  const clean = rawLabel.replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();

  if (!clean) return 'Right here!';
  if (lower.includes('call 3d runner')) return 'Right here, buddy!';
  if (lower.includes('add to bag')) return 'Added to your Bag!';
  if (lower.includes('bag')) return 'Checking your Bag!';
  if (lower.includes('place order')) return 'Order confirmed!';
  if (lower.includes('my orders') || lower.includes('track')) return 'Tracking live!';
  if (lower.includes('edit address') || lower.includes('add address') || lower.includes('save address')) {
    return 'Address ready!';
  }
  if (lower.includes('details')) return 'Checking item!';
  if (lower.includes('shop admin') || lower.includes('open shop')) return 'Opening Shop Admin!';
  if (lower.includes('new shop') || lower.includes('register')) return 'New Shop portal!';
  if (lower.includes('start shopping') || lower.includes('demo')) return 'Let us shop!';
  if (lower.includes('analyze') || lower.includes('photo') || lower.includes('sample')) {
    return 'Scanning photo!';
  }
  if (lower.includes('save & notify')) return 'Updating delivery!';
  if (lower.includes('shops')) return 'Browsing shops!';
  if (lower.includes('storefront')) return 'Back to storefront!';

  const short = clean.length > 22 ? `${clean.slice(0, 20)}...` : clean;
  return `Here at ${short}!`;
}
