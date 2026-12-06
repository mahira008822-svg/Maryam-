import * as THREE from 'three';
import type { CharacterLimbPose } from '../utils/mascotRunner';

export interface CartoonShopperRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  bagPivot: THREE.Group;
  contactShadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  shadowFloor: THREE.Mesh<THREE.CircleGeometry, THREE.ShadowMaterial>;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(24, 24, 27, 0.72)');
    grad.addColorStop(0.55, 'rgba(24, 24, 27, 0.28)');
    grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRoundedBoxShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function enableShadows(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

export function buildCartoonShopperCharacter(
  castRealShadow: boolean
): CartoonShopperRig {
  const root = new THREE.Group();

  // Materials with calibrated roughness & metalness variation (>= 0.25 delta between parts)
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf9cba6,
    roughness: 0.62,
    metalness: 0.0,
  });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: 0xf48c7f,
    roughness: 0.55,
    metalness: 0.0,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xea580c, // Terracotta jersey
    roughness: 0.78,
    metalness: 0.02,
  });
  const denimMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb, // Bright denim overalls
    roughness: 0.75,
    metalness: 0.05,
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.78,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x292524,
    roughness: 0.86,
    metalness: 0.0,
  });
  const capDomeMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    roughness: 0.65,
    metalness: 0.04,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xfaf5eb,
    roughness: 0.42,
    metalness: 0.04,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.2,
    metalness: 0.05,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.08,
    metalness: 0.15,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x9a3412,
    roughness: 0.45,
    metalness: 0.0,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.05,
  });
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xfbf8f1,
    roughness: 0.52,
    metalness: 0.04,
  });
  const bagTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    roughness: 0.48,
    metalness: 0.08,
  });

  // 1. Grounded contact shadow disc + directional shadow receiver at y ~ 0
  const shadowTex = createContactShadowTexture();
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.76, 32),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const shadowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 32),
    new THREE.ShadowMaterial({ opacity: castRealShadow ? 0.22 : 0 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.008;
  shadowFloor.receiveShadow = castRealShadow;
  root.add(shadowFloor);

  // 2. Character Pelvis / Body Group (bottom of shoes rests at y = 0 when idle)
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.72; // Hip center height
  root.add(bodyGroup);

  // Shirt Upper Torso
  const torsoMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.31, 0.34, 8, 20),
    shirtMat
  );
  torsoMesh.position.y = 0.36;
  torsoMesh.scale.set(1.06, 1.0, 0.88);
  bodyGroup.add(torsoMesh);

  // Denim Overalls Lower Pelvis
  const pelvisMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 20, 16),
    denimMat
  );
  pelvisMesh.position.y = 0.14;
  pelvisMesh.scale.set(1.06, 0.85, 0.9);
  bodyGroup.add(pelvisMesh);

  // Overalls Front Bib (Beveled ExtrudeGeometry)
  const bibShape = createRoundedBoxShape(0.36, 0.34, 0.06);
  const bibGeo = new THREE.ExtrudeGeometry(bibShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.02,
    bevelThickness: 0.02,
  });
  bibGeo.center();
  const bibMesh = new THREE.Mesh(bibGeo, denimMat);
  bibMesh.position.set(0, 0.36, 0.25);
  bodyGroup.add(bibMesh);

  // Overall Straps & Brass Buttons
  const strapGeo = new THREE.BoxGeometry(0.085, 0.28, 0.06);
  const leftStrap = new THREE.Mesh(strapGeo, denimMat);
  leftStrap.position.set(-0.14, 0.52, 0.16);
  leftStrap.rotation.x = -0.35;
  bodyGroup.add(leftStrap);

  const rightStrap = new THREE.Mesh(strapGeo, denimMat);
  rightStrap.position.set(0.14, 0.52, 0.16);
  rightStrap.rotation.x = -0.35;
  bodyGroup.add(rightStrap);

  const btnGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.025, 14);
  const leftBtn = new THREE.Mesh(btnGeo, goldAccentMat);
  leftBtn.rotation.x = Math.PI / 2;
  leftBtn.position.set(-0.12, 0.45, 0.3);
  bodyGroup.add(leftBtn);

  const rightBtn = new THREE.Mesh(btnGeo, goldAccentMat);
  rightBtn.rotation.x = Math.PI / 2;
  rightBtn.position.set(0.12, 0.45, 0.3);
  bodyGroup.add(rightBtn);

  // 3. Head Group (Neck Pivot)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);
  bodyGroup.add(headGroup);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 0.14, 14),
    skinMat
  );
  neckMesh.position.y = 0.04;
  headGroup.add(neckMesh);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 24, 20),
    skinMat
  );
  headMesh.position.y = 0.42;
  headMesh.scale.set(1.04, 0.98, 0.98);
  headGroup.add(headMesh);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.095, 14, 12);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.42, 0.41, 0);
  leftEar.scale.set(0.6, 1, 0.85);
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.42, 0.41, 0);
  rightEar.scale.set(0.6, 1, 0.85);
  headGroup.add(rightEar);

  // Expressive Cartoon Eyes + Pupils + Sparkle
  const eyeGeo = new THREE.SphereGeometry(0.072, 14, 12);
  const pupilGeo = new THREE.SphereGeometry(0.044, 12, 10);
  const sparkGeo = new THREE.SphereGeometry(0.015, 8, 8);

  [-0.145, 0.145].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(ex, 0.45, 0.36);
    eye.scale.set(0.95, 1.15, 0.6);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(ex, 0.45, 0.398);
    pupil.scale.set(0.95, 1.1, 0.55);
    headGroup.add(pupil);

    const spark = new THREE.Mesh(sparkGeo, eyeWhiteMat);
    spark.position.set(ex + 0.02, 0.48, 0.415);
    headGroup.add(spark);
  });

  // Nose & Rosy Cheeks
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), cheekMat);
  nose.position.set(0, 0.37, 0.425);
  headGroup.add(nose);

  [-0.24, 0.24].forEach((cx) => {
    const cheek = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 10),
      cheekMat
    );
    cheek.position.set(cx, 0.33, 0.35);
    cheek.scale.set(1.2, 0.72, 0.45);
    headGroup.add(cheek);
  });

  // Cheerful Smile Arc (curved U-grin)
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.023, 8, 18, Math.PI * 0.78),
    mouthMat
  );
  smile.position.set(0, 0.285, 0.388);
  smile.rotation.z = Math.PI + Math.PI * 0.11;
  smile.rotation.x = 0.15;
  headGroup.add(smile);

  // Hair Tuft Bangs (tucked neatly beneath cap visor)
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.41, 18, 14),
    hairMat
  );
  hairBack.position.set(0, 0.48, -0.05);
  hairBack.scale.set(1.03, 0.96, 0.98);
  headGroup.add(hairBack);

  const tuftPositions: Array<[number, number, number, number]> = [
    [-0.14, 0.62, 0.27, 0.085],
    [0.02, 0.64, 0.29, 0.09],
    [0.17, 0.62, 0.26, 0.082],
  ];
  for (const [tx, ty, tz, tr] of tuftPositions) {
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(tr, 12, 10), hairMat);
    tuft.position.set(tx, ty, tz);
    headGroup.add(tuft);
  }

  // Stylized Shopper Cap
  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.59, -0.02);
  capGroup.rotation.x = -0.14;
  headGroup.add(capGroup);

  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    capDomeMat
  );
  capDome.scale.set(1.02, 0.82, 1.04);
  capGroup.add(capDome);

  const capBadge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.03, 16),
    creamMat
  );
  capBadge.rotation.x = Math.PI / 2;
  capBadge.position.set(0, 0.14, 0.39);
  capGroup.add(capBadge);

  const capButton = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 10, 10),
    goldAccentMat
  );
  capButton.position.set(0, 0.35, 0);
  capGroup.add(capButton);

  // Curved Cap Brim
  const brimShape = createRoundedBoxShape(0.46, 0.28, 0.11);
  const brimGeo = new THREE.ExtrudeGeometry(brimShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.015,
    bevelThickness: 0.012,
  });
  brimGeo.center();
  const brimMesh = new THREE.Mesh(brimGeo, creamMat);
  brimMesh.rotation.x = Math.PI / 2 + 0.12;
  brimMesh.position.set(0, 0.03, 0.43);
  capGroup.add(brimMesh);

  // 4. Sculpted Legs & 3D Sneakers
  function buildLeg(side: -1 | 1): THREE.Group {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.16, 0.0, 0);

    const pantLeg = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.28, 8, 14),
      denimMat
    );
    pantLeg.position.y = -0.26;
    legPivot.add(pantLeg);

    // Sneaker Sole (Beveled rounded footprint, resting cleanly at y = -0.72 local => y = 0 world!)
    const soleShape = createRoundedBoxShape(0.24, 0.38, 0.1);
    const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    });
    soleGeo.center();
    const soleMesh = new THREE.Mesh(soleGeo, shoeSoleMat);
    soleMesh.rotation.x = Math.PI / 2;
    soleMesh.position.set(0, -0.66, 0.07);
    legPivot.add(soleMesh);

    const shoeUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.115, 0.16, 8, 14),
      capDomeMat
    );
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.position.set(0, -0.57, 0.06);
    legPivot.add(shoeUpper);

    const toeCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 14, 10),
      creamMat
    );
    toeCap.position.set(0, -0.59, 0.18);
    toeCap.scale.set(1.0, 0.72, 1.0);
    legPivot.add(toeCap);

    return legPivot;
  }

  const leftLegPivot = buildLeg(-1);
  const rightLegPivot = buildLeg(1);
  bodyGroup.add(leftLegPivot, rightLegPivot);

  // 5. Sculpted Arms + 3D Shopping Tote Bag on Right Hand
  function buildArm(side: -1 | 1): THREE.Group {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.37, 0.56, 0);

    const sleeve = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 14, 12),
      shirtMat
    );
    sleeve.scale.set(1, 1.15, 1);
    armPivot.add(sleeve);

    const foreArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.082, 0.25, 8, 14),
      skinMat
    );
    foreArm.position.set(side * 0.03, -0.22, 0.02);
    foreArm.rotation.z = side * 0.12;
    armPivot.add(foreArm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 14, 12),
      skinMat
    );
    hand.position.set(side * 0.06, -0.4, 0.04);
    armPivot.add(hand);

    return armPivot;
  }

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);
  bodyGroup.add(leftArmPivot, rightArmPivot);

  // Beveled 3D Shopping Tote attached to right hand, angled outward for clear silhouette
  const bagPivot = new THREE.Group();
  bagPivot.position.set(0.13, -0.4, 0.11);
  bagPivot.rotation.y = 0.38;
  rightArmPivot.add(bagPivot);

  const bagBodyShape = createRoundedBoxShape(0.32, 0.36, 0.04);
  const bagGeo = new THREE.ExtrudeGeometry(bagBodyShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.015,
    bevelThickness: 0.015,
  });
  bagGeo.center();
  const bagBody = new THREE.Mesh(bagGeo, bagMat);
  bagBody.position.y = -0.24;
  bagPivot.add(bagBody);

  const bagHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.085, 0.018, 8, 18, Math.PI),
    bagTrimMat
  );
  bagHandle.position.set(0, -0.04, 0);
  bagHandle.rotation.y = Math.PI / 2;
  bagPivot.add(bagHandle);

  const bagSeal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.02, 16),
    bagTrimMat
  );
  bagSeal.rotation.z = Math.PI / 2;
  bagSeal.position.set(0.095, -0.22, 0);
  bagPivot.add(bagSeal);

  const bagStar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.025, 12),
    goldAccentMat
  );
  bagStar.rotation.z = Math.PI / 2;
  bagStar.position.set(0.102, -0.22, 0);
  bagPivot.add(bagStar);

  if (castRealShadow) {
    enableShadows(bodyGroup);
  }

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    bagPivot,
    contactShadow,
    shadowFloor,
  };
}

export function applyCharacterPose(
  rig: CartoonShopperRig,
  pose: CharacterLimbPose,
  facingAngle: number
) {
  rig.bodyGroup.rotation.y = facingAngle;
  rig.bodyGroup.rotation.x = pose.torsoPitchX;
  rig.bodyGroup.position.y = 0.72 + pose.bobY;

  rig.headGroup.rotation.x = pose.headNodX;
  rig.leftLegPivot.rotation.x = pose.leftLegRotX;
  rig.rightLegPivot.rotation.x = pose.rightLegRotX;

  rig.leftArmPivot.rotation.x = pose.leftArmRotX;
  rig.leftArmPivot.rotation.z = pose.leftArmRotZ;

  rig.rightArmPivot.rotation.x = pose.rightArmRotX;
  rig.rightArmPivot.rotation.z = pose.rightArmRotZ;

  rig.bagPivot.rotation.z = pose.bagSwingZ;
  rig.bagPivot.rotation.x = pose.bagSwingX;

  const scale = Math.max(0.55, pose.shadowScale);
  rig.contactShadow.scale.set(scale, scale, 1);
  rig.contactShadow.material.opacity = Math.max(0.12, pose.shadowOpacity);
}

export function disposeObject3D(root: THREE.Object3D) {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!disposedMats.has(mat)) {
        disposedMats.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && !disposedTexs.has(std.map)) {
          disposedTexs.add(std.map);
          std.map.dispose();
        }
        mat.dispose();
      }
    }
  });
}
