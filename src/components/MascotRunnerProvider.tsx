import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Footprints } from 'lucide-react';
import {
  applyCharacterPose,
  buildCartoonShopperCharacter,
  disposeObject3D,
} from './Mascot3DCharacter';
import {
  computeLimbPose,
  computeTargetAnchor,
  getActionReactionCopy,
  stepRunnerMotion,
  type RunnerMode,
  type RunnerMotionState,
  type RunnerPoint,
} from '../utils/mascotRunner';

interface MascotRunnerContextValue {
  mode: RunnerMode;
  reactionText: string;
  summonToElement: (el: HTMLElement | null, customReaction?: string) => void;
  returnHome: () => void;
}

const MascotRunnerContext = createContext<MascotRunnerContextValue>({
  mode: 'idle',
  reactionText: 'Welcome! Swagat Hai!',
  summonToElement: () => {},
  returnHome: () => {},
});

export function useMascotRunner() {
  return useContext(MascotRunnerContext);
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getMascotSize(viewportWidth: number): number {
  return viewportWidth < 640 ? 128 : 164;
}

function findHomeAnchor(size: number): RunnerPoint {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const homeEl = document.querySelector<HTMLElement>('[data-mascot-home="true"]');
  if (homeEl) {
    const rect = homeEl.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20 && rect.bottom > 0 && rect.top < viewport.height) {
      return computeTargetAnchor(rect, viewport, size, true);
    }
  }
  return {
    x: Math.max(size * 0.5 + 12, viewport.width - size * 0.5 - 20),
    y: Math.max(size * 0.5 + 20, viewport.height - size * 0.5 - 64),
  };
}

function CssFallback3DShopper({
  mode,
  facingAngle,
}: {
  mode: RunnerMode;
  facingAngle: number;
}) {
  const flip = facingAngle < -0.15 ? -1 : 1;
  return (
    <div
      className="relative flex h-full w-full items-center justify-center select-none"
      style={{ transform: `scaleX(${flip})` }}
    >
      <div
        className={`relative h-24 w-20 flex flex-col items-center justify-end ${
          mode === 'running'
            ? 'animate-bounce'
            : mode === 'reacting'
              ? '-translate-y-2 transition-transform'
              : 'mascot-float'
        }`}
      >
        {/* Cap + Head */}
        <div className="relative h-9 w-9 rounded-full bg-gradient-to-br from-[#FCD5B5] to-[#E5A97C] shadow-md border border-[#D4956A]">
          <div className="absolute -top-1.5 left-0 right-0 h-4 rounded-t-full bg-gradient-to-r from-[#EA580C] to-[#9A3412]" />
          <div className="absolute top-1.5 -right-2 h-1.5 w-4 rounded-full bg-[#FAF5EB] shadow-sm" />
          <div className="absolute top-4 left-2 h-1.5 w-1.5 rounded-full bg-zinc-900" />
          <div className="absolute top-4 right-2 h-1.5 w-1.5 rounded-full bg-zinc-900" />
        </div>
        {/* Body + Bag */}
        <div className="relative -mt-1 h-9 w-9 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] shadow-md">
          <div className="absolute -right-2.5 top-2 h-5 w-4 rounded-md bg-gradient-to-br from-[#FAF5EB] to-[#E6DFD3] border border-[#C2410C]/40 shadow" />
        </div>
        {/* Legs */}
        <div className="flex gap-2 -mt-1">
          <div className="h-4 w-2.5 rounded-b-full bg-[#1E40AF]" />
          <div className="h-4 w-2.5 rounded-b-full bg-[#1E40AF]" />
        </div>
        {/* Ground Shadow */}
        <div className="mt-0.5 h-2.5 w-14 rounded-full bg-zinc-900/25 blur-[2px]" />
      </div>
    </div>
  );
}

export function MascotRunnerProvider({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const [uiState, setUiState] = useState<{
    mode: RunnerMode;
    reactionText: string;
    facingAngle: number;
    isAway: boolean;
  }>({
    mode: 'idle',
    reactionText: 'Welcome! Swagat Hai!',
    facingAngle: 0.18,
    isAway: false,
  });

  const initialAnchor =
    typeof window !== 'undefined'
      ? { x: Math.min(280, window.innerWidth * 0.25), y: 320 }
      : { x: 240, y: 320 };

  const motionRef = useRef<RunnerMotionState>({
    x: initialAnchor.x,
    y: initialAnchor.y,
    vx: 0,
    vy: 0,
    facingAngle: 0.18,
    stridePhase: 0,
    mode: 'idle',
    reactionTimer: 0,
    idleTime: 0,
  });

  const targetRef = useRef<RunnerPoint>(initialAnchor);
  const lastTargetElRef = useRef<HTMLElement | null>(null);
  const pinnedOutsideHomeRef = useRef(false);
  const returnTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const [showBubble, setShowBubble] = useState(true);
  const lastUiSyncRef = useRef<{ mode: RunnerMode; text: string }>({
    mode: 'idle',
    text: 'Welcome! Swagat Hai!',
  });

  const syncContainerPosition = useCallback((x: number, y: number, size: number) => {
    const el = containerRef.current;
    if (!el) return;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.transform = `translate3d(${Math.round(x - size * 0.5)}px, ${Math.round(y - size * 0.5)}px, 0)`;
  }, []);

  const returnHome = useCallback(() => {
    pinnedOutsideHomeRef.current = false;
    lastTargetElRef.current = null;
    const size = getMascotSize(window.innerWidth);
    const home = findHomeAnchor(size);
    targetRef.current = home;
    setShowBubble(false);
    setUiState((prev) => ({
      ...prev,
      isAway: false,
      reactionText: 'Welcome! Swagat Hai!',
    }));
  }, []);

  const summonToElement = useCallback(
    (el: HTMLElement | null, customReaction?: string) => {
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const size = getMascotSize(viewport.width);
      const isHomePedestal = el.getAttribute('data-mascot-home') === 'true';
      const anchor = computeTargetAnchor(rect, viewport, size, isHomePedestal);

      lastTargetElRef.current = isHomePedestal ? null : el;
      pinnedOutsideHomeRef.current = !isHomePedestal;
      targetRef.current = anchor;

      const labelText =
        customReaction ||
        el.getAttribute('data-mascot-label') ||
        el.getAttribute('aria-label') ||
        el.innerText ||
        '';
      const nextReaction = getActionReactionCopy(labelText);

      lastUiSyncRef.current = {
        mode: 'running',
        text: nextReaction,
      };
      setShowBubble(!isHomePedestal);
      setUiState({
        mode: 'running',
        reactionText: nextReaction,
        facingAngle: motionRef.current.facingAngle,
        isAway: !isHomePedestal,
      });

      if (returnTimerRef.current) window.clearTimeout(returnTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);

      bubbleTimerRef.current = window.setTimeout(() => {
        setShowBubble(false);
      }, 3600);

      if (!isHomePedestal) {
        returnTimerRef.current = window.setTimeout(() => {
          pinnedOutsideHomeRef.current = false;
          lastTargetElRef.current = null;
          const nextHome = findHomeAnchor(getMascotSize(window.innerWidth));
          targetRef.current = nextHome;
          setUiState((prev) => ({ ...prev, isAway: false }));
        }, 5800);
      }
    },
    []
  );

  // Snap to initial home pedestal once DOM settles on first paint & on resize
  useEffect(() => {
    const snapHome = () => {
      if (pinnedOutsideHomeRef.current) return;
      const size = getMascotSize(window.innerWidth);
      const home = findHomeAnchor(size);
      motionRef.current.x = home.x;
      motionRef.current.y = home.y;
      targetRef.current = home;
      syncContainerPosition(home.x, home.y, size);
    };

    const rafId = requestAnimationFrame(snapHome);
    const tId = window.setTimeout(snapHome, 180);

    const onResize = () => {
      const size = getMascotSize(window.innerWidth);
      if (!pinnedOutsideHomeRef.current) {
        const home = findHomeAnchor(size);
        motionRef.current.x = home.x;
        motionRef.current.y = home.y;
        targetRef.current = home;
      }
      syncContainerPosition(motionRef.current.x, motionRef.current.y, size);
    };

    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(tId);
      window.removeEventListener('resize', onResize);
    };
  }, [syncContainerPosition]);

  // Global passive capture click listener: any main button press automatically sends the 3D shopper running there!
  useEffect(() => {
    function handleGlobalClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest<HTMLElement>(
        'button, [role="tab"], [data-mascot-target="true"]'
      );
      if (!interactive) return;
      if (interactive.getAttribute('data-mascot-ignore') === 'true') return;

      summonToElement(interactive);
    }

    document.addEventListener('click', handleGlobalClick, { capture: true });
    return () => {
      document.removeEventListener('click', handleGlobalClick, { capture: true });
    };
  }, [summonToElement]);

  // Mount Three.js WebGL character once with software-WebGL pacing & zero GC loop
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const prefersReducedMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initialSize = getMascotSize(window.innerWidth);
    renderer.setSize(initialSize, initialSize);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Studio environment reflections for gold buttons & eyes
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Calibrated PerspectiveCamera framing full 3D shopper + ground shadow with generous margin
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 1.85, 5.1);
    camera.lookAt(0, 1.0, 0);

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xf3e5d8, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.9);
    keyLight.position.set(2.8, 5.2, 3.6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2;
      keyLight.shadow.camera.right = 2;
      keyLight.shadow.camera.top = 2.5;
      keyLight.shadow.camera.bottom = -1.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffedd5, 0.85);
    rimLight.position.set(-3.0, 3.2, -2.8);
    scene.add(rimLight);

    const character = buildCartoonShopperCharacter(!isSoftwareGl);
    scene.add(character.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let currentCanvasSize = initialSize;

    function afterDraw(cb: () => void, idlePauseMs: number) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, idlePauseMs);
            }
          };
          frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback below
      }
      frameId = window.setTimeout(cb, idlePauseMs);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      const size = getMascotSize(window.innerWidth);
      if (size !== currentCanvasSize) {
        currentCanvasSize = size;
        renderer.setSize(size, size);
      }

      // If docked at home (or if clicked button unmounted on screen change), track home pedestal cleanly
      if (
        pinnedOutsideHomeRef.current &&
        lastTargetElRef.current &&
        !document.contains(lastTargetElRef.current)
      ) {
        pinnedOutsideHomeRef.current = false;
        lastTargetElRef.current = null;
      }
      if (!pinnedOutsideHomeRef.current) {
        targetRef.current = findHomeAnchor(size);
      }

      const nextState = prefersReducedMotion
        ? {
            ...motionRef.current,
            x: targetRef.current.x,
            y: targetRef.current.y,
            mode: 'idle' as RunnerMode,
          }
        : stepRunnerMotion(motionRef.current, targetRef.current, rawDt);

      motionRef.current = nextState;
      syncContainerPosition(nextState.x, nextState.y, size);

      const pose = computeLimbPose(
        nextState.mode,
        nextState.stridePhase,
        nextState.reactionTimer,
        nextState.idleTime
      );
      applyCharacterPose(character, pose, nextState.facingAngle);

      // Update React HUD & container data-attributes only on mode transitions (<< 10Hz)
      if (containerRef.current) {
        containerRef.current.setAttribute('data-mascot-state', nextState.mode);
      }
      if (lastUiSyncRef.current.mode !== nextState.mode) {
        lastUiSyncRef.current.mode = nextState.mode;
        setUiState((prev) => ({
          ...prev,
          mode: nextState.mode,
          facingAngle: nextState.facingAngle,
          isAway: pinnedOutsideHomeRef.current && nextState.mode !== 'idle',
        }));
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        // Active run/reaction updates swiftly; gentle idle saves headless CPU cycles
        const pauseMs = nextState.mode === 'idle' ? 180 : 75;
        afterDraw(tick, pauseMs);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (returnTimerRef.current) window.clearTimeout(returnTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObject3D(character.root);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [syncContainerPosition]);

  return (
    <MascotRunnerContext.Provider
      value={{
        mode: uiState.mode,
        reactionText: uiState.reactionText,
        summonToElement,
        returnHome,
      }}
    >
      {children}

      {/* Screen-wide Non-Blocking 3D Shopper Runner Overlay */}
      <div
        ref={containerRef}
        data-testid="mascot-3d-runner"
        data-mascot-state={uiState.mode}
        data-mascot-reaction={uiState.reactionText}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[60] will-change-transform"
        style={{ width: 164, height: 164 }}
      >
        {(uiState.isAway || (showBubble && uiState.mode !== 'idle')) &&
          uiState.reactionText && (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border border-[#E6DFD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] shadow-sm">
              {uiState.mode === 'running' ? 'On my way!' : uiState.reactionText}
            </div>
          )}

        <div ref={canvasMountRef} className="h-full w-full">
          {webglFailed && (
            <CssFallback3DShopper
              mode={uiState.mode}
              facingAngle={uiState.facingAngle}
            />
          )}
        </div>
      </div>
    </MascotRunnerContext.Provider>
  );
}

interface MascotHomePedestalProps {
  className?: string;
}

export function MascotHomePedestal({ className = '' }: MascotHomePedestalProps) {
  return (
    <div
      data-mascot-home="true"
      aria-label="3D Bazaar Buddy stage"
      className={`relative flex items-end justify-center overflow-hidden rounded-3xl border border-[#E6DFD3] bg-gradient-to-b from-[#FAF8F5] to-[#EFE8DC] shadow-sm ${className}`}
    >
      <div
        aria-hidden="true"
        className="mb-3 h-4 w-24 rounded-full border border-[#DED7CB] bg-[#E8DFD0]/70"
      />
    </div>
  );
}

interface CallRunnerButtonProps {
  label?: string;
  className?: string;
}

export function CallRunnerButton({
  label = 'Call 3D Runner Here',
  className = '',
}: CallRunnerButtonProps) {
  const { summonToElement } = useMascotRunner();
  return (
    <button
      type="button"
      data-mascot-label={label}
      onClick={(e) => summonToElement(e.currentTarget, label)}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-[#C2410C]/35 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-[#C2410C] hover:bg-orange-100 transition-colors whitespace-nowrap ${className}`}
    >
      <Footprints className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
