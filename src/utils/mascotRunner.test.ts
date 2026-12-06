import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLimbPose,
  computeTargetAnchor,
  getActionReactionCopy,
  stepRunnerMotion,
  type RunnerMotionState,
} from './mascotRunner';

test('computeTargetAnchor places mascot beside button without covering center or overflowing mobile viewport', () => {
  const anchor = computeTargetAnchor(
    { left: 600, top: 400, width: 140, height: 42 },
    { width: 1440, height: 900 },
    160,
    false
  );
  // Placed to the left of the button
  assert.ok(anchor.x < 600);
  assert.ok(anchor.x >= 88);

  // Near left edge falls back cleanly to right side inside viewport
  const leftEdge = computeTargetAnchor(
    { left: 10, top: 20, width: 100, height: 40 },
    { width: 390, height: 844 },
    132,
    false
  );
  assert.ok(leftEdge.x >= 74);
  assert.ok(leftEdge.x <= 390 - 74);
  assert.ok(leftEdge.y >= 78);
});

test('computeTargetAnchor centers mascot when preferCenter is true for home pedestal', () => {
  const home = computeTargetAnchor(
    { left: 200, top: 300, width: 180, height: 180 },
    { width: 1440, height: 900 },
    160,
    true
  );
  assert.equal(home.x, 290);
  assert.equal(home.y, 390);
});

test('stepRunnerMotion transitions smoothly from running to reacting to idle upon arrival', () => {
  let state: RunnerMotionState = {
    x: 100,
    y: 100,
    vx: 0,
    vy: 0,
    facingAngle: 0.18,
    stridePhase: 0,
    mode: 'idle',
    reactionTimer: 0,
    idleTime: 0,
  };

  const target = { x: 500, y: 300 };
  state = stepRunnerMotion(state, target, 0.016);
  assert.equal(state.mode, 'running');
  assert.ok(state.x > 100);
  assert.ok(state.stridePhase > 0);
  assert.ok(state.facingAngle > 0.18); // Turns right toward +dx

  // Advance until arrival
  for (let i = 0; i < 120; i += 1) {
    state = stepRunnerMotion(state, target, 0.03);
    if (state.mode === 'reacting') break;
  }
  assert.equal(state.mode, 'reacting');
  assert.equal(state.x, target.x);
  assert.equal(state.y, target.y);

  // Advance reaction timer to settle into idle
  for (let i = 0; i < 60; i += 1) {
    state = stepRunnerMotion(state, target, 0.03);
  }
  assert.equal(state.mode, 'idle');
});

test('computeLimbPose produces anti-phase running legs/arms and lifted hop shadow scaling', () => {
  const runPose = computeLimbPose('running', Math.PI / 2, 0, 0);
  assert.ok(runPose.leftLegRotX > 0.8);
  assert.ok(runPose.rightLegRotX < -0.8);
  // Opposite arm swings backward when left leg kicks forward
  assert.ok(runPose.leftArmRotX < -0.7);
  assert.ok(runPose.rightArmRotX > 0.5);
  assert.ok(runPose.torsoPitchX > 0.15);

  const reactPose = computeLimbPose('reacting', 0, 1.125, 0);
  assert.ok(reactPose.leftArmRotZ > 1.8); // Arm raised cheering
  assert.ok(reactPose.bobY > 0.1);
  assert.ok(reactPose.shadowScale < 0.9);

  const idlePose = computeLimbPose('idle', 0, 0, 1);
  assert.equal(idlePose.leftLegRotX, 0);
  assert.equal(idlePose.rightLegRotX, 0);
});

test('getActionReactionCopy returns friendly contextual reactions', () => {
  assert.equal(getActionReactionCopy('Call 3D Runner Here'), 'Right here, buddy!');
  assert.equal(getActionReactionCopy('Add to Bag'), 'Added to your Bag!');
  assert.equal(getActionReactionCopy('My Orders (2)'), 'Tracking live!');
});
