import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { CoachExerciseId } from '../../constants/exerciseCoachCatalog';

interface CoachSceneProps {
  exerciseId: CoachExerciseId;
  cycleSeconds: number;
  isPlaying: boolean;
  resetSignal: number;
  onPhaseChange: (normalizedPhase: number) => void;
}

interface HumanoidProps {
  exerciseId: CoachExerciseId;
  cycleSeconds: number;
  isPlaying: boolean;
  resetSignal: number;
  onPhaseChange: (normalizedPhase: number) => void;
}

/**
 * Builds a smooth Y-axis lathe profile going downward from y = 0 (top) to y = -length (bottom).
 */
function buildLatheLimb(
  profile: Array<[number, number]>, // [normalizedY (0..1 top-to-bottom), radius]
  length: number,
  radialSegments = 20
): THREE.LatheGeometry {
  const pts = profile.map(([t, r]) => new THREE.Vector2(Math.max(0.001, r), -t * length));
  const geom = new THREE.LatheGeometry(pts, radialSegments);
  geom.computeVertexNormals();
  return geom;
}

const PALETTE = {
  skin: '#c68652',
  hair: '#15181e',
  eyebrow: '#181a20',
  sclera: '#f8fafc',
  iris: '#231710',
  lips: '#9e5949',
  shirt: '#374151',
  teal: '#14b8a6',
  shorts: '#1e3a5f',
  watchBand: '#0f172a',
  watchFace: '#1e293b',
  shoeUpper: '#64748b',
  shoeSole: '#f1f5f9',
  shoeOutsole: '#334155',
  sock: '#e2e8f0',
};

const ArticulatedHumanCoach: React.FC<HumanoidProps> = ({
  exerciseId,
  cycleSeconds,
  isPlaying,
  resetSignal,
  onPhaseChange,
}) => {
  const pelvisRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const leftShoulderRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const leftHipRef = useRef<THREE.Group>(null);
  const rightHipRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const elapsedRef = useRef(0);
  const lastReportedBucketRef = useRef(-1);

  // Precompute smooth sculpted lathe geometries once
  const geometries = useMemo(() => {
    // Upper torso + waist athletic T-shirt profile (origin at waist bottom y=0 -> chest/shoulder top y=+0.46)
    const torsoPts = [
      [0.001, 0.0],
      [0.125, 0.02],
      [0.128, 0.08], // Waist
      [0.122, 0.17], // Tapered lower ribs
      [0.148, 0.29], // Ribcage
      [0.168, 0.38], // Chest / lat spread
      [0.152, 0.43], // Upper shoulder slope
      [0.068, 0.455], // Collar base
      [0.001, 0.46],
    ].map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
    const torsoGeom = new THREE.LatheGeometry(torsoPts, 28);
    torsoGeom.scale(1.05, 1.0, 0.72); // Naturally wider left-to-right than front-to-back
    torsoGeom.computeVertexNormals();

    // Navy shorts pelvis cup (spans y=-0.06 to y=+0.11 so hips blend into waist & thighs seamlessly)
    const pelvisPts = [
      [0.001, -0.05],
      [0.132, -0.03],
      [0.142, 0.03],
      [0.134, 0.11],
      [0.001, 0.12],
    ].map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
    const pelvisGeom = new THREE.LatheGeometry(pelvisPts, 24);
    pelvisGeom.scale(1.06, 1.0, 0.76);
    pelvisGeom.computeVertexNormals();

    // T-shirt short sleeve cap (upper half of upper arm 0..0.14m)
    const sleeveGeom = buildLatheLimb(
      [
        [0.0, 0.001],
        [0.03, 0.054],
        [0.25, 0.058],
        [0.48, 0.053],
        [0.52, 0.001],
      ],
      0.27,
      20
    );

    // Tapered skin upper arm overlapping smoothly under sleeve down to elbow (0..0.27m)
    const upperArmSkinGeom = buildLatheLimb(
      [
        [0.15, 0.001],
        [0.2, 0.047],
        [0.55, 0.046],
        [0.85, 0.039],
        [1.0, 0.036],
      ],
      0.27,
      20
    );

    // Tapered forearm (0..0.245m, thicker near elbow -> slim tapered wrist)
    const forearmGeom = buildLatheLimb(
      [
        [0.0, 0.034],
        [0.15, 0.041],
        [0.45, 0.038],
        [0.8, 0.029],
        [1.0, 0.026],
      ],
      0.245,
      20
    );

    // Shorts thigh cuff (top half of thigh 0..0.20m)
    const shortsLegGeom = buildLatheLimb(
      [
        [0.0, 0.001],
        [0.05, 0.077],
        [0.28, 0.075],
        [0.48, 0.068],
        [0.5, 0.001],
      ],
      0.41,
      22
    );

    // Tapered thigh skin overlapping inside shorts down to knee (0..0.41m)
    const thighSkinGeom = buildLatheLimb(
      [
        [0.22, 0.001],
        [0.26, 0.067],
        [0.55, 0.062],
        [0.82, 0.052],
        [1.0, 0.047],
      ],
      0.41,
      22
    );

    // Tapered calf / shin (knee -> gastrocnemius curve -> slim ankle, 0..0.40m)
    const shinGeom = buildLatheLimb(
      [
        [0.0, 0.045],
        [0.16, 0.052],
        [0.36, 0.053], // Natural calf muscle curve
        [0.68, 0.039],
        [0.92, 0.032],
        [1.0, 0.03],
      ],
      0.4,
      22
    );

    return {
      torsoGeom,
      pelvisGeom,
      sleeveGeom,
      upperArmSkinGeom,
      forearmGeom,
      shortsLegGeom,
      thighSkinGeom,
      shinGeom,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  useEffect(() => {
    elapsedRef.current = 0;
    lastReportedBucketRef.current = -1;
    onPhaseChange(0);
  }, [exerciseId, resetSignal]);

  useFrame((_, delta) => {
    if (isPlaying) {
      elapsedRef.current += Math.min(delta, 0.1);
    }
    const progress = (elapsedRef.current % cycleSeconds) / cycleSeconds;
    const rad = progress * Math.PI * 2;
    const bucket = Math.floor(progress * 20);
    if (bucket !== lastReportedBucketRef.current) {
      lastReportedBucketRef.current = bucket;
      onPhaseChange(progress);
    }

    const pelvis = pelvisRef.current;
    const torso = torsoRef.current;
    const lSh = leftShoulderRef.current;
    const rSh = rightShoulderRef.current;
    const lEl = leftElbowRef.current;
    const rEl = rightElbowRef.current;
    const lHip = leftHipRef.current;
    const rHip = rightHipRef.current;
    const lKnee = leftKneeRef.current;
    const rKnee = rightKneeRef.current;
    if (!pelvis || !torso || !lSh || !rSh || !lEl || !rEl || !lHip || !rHip || !lKnee || !rKnee) {
      return;
    }

    // Neutral athletic standing pose (pelvis hip centers at y = 0.917 so shoe soles sit flush on mat y = 0)
    pelvis.position.set(0, 0.917, 0);
    pelvis.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    lSh.rotation.set(0, 0, 0.12);
    rSh.rotation.set(0, 0, -0.12);
    lEl.rotation.set(-0.14, 0, 0);
    rEl.rotation.set(-0.14, 0, 0);
    lHip.rotation.set(0, 0, 0);
    rHip.rotation.set(0, 0, 0);
    lKnee.rotation.set(0, 0, 0);
    rKnee.rotation.set(0, 0, 0);

    if (exerciseId === 'squat') {
      const depth = (1 - Math.cos(rad)) * 0.5;
      // Foot-height lock so soles stay planted on the mat cleanly
      pelvis.position.y = 0.917 - depth * 0.285;
      pelvis.position.z = -depth * 0.08;
      torso.rotation.x = depth * 0.34;
      lHip.rotation.x = -depth * 1.12;
      rHip.rotation.x = -depth * 1.12;
      lKnee.rotation.x = depth * 1.28;
      rKnee.rotation.x = depth * 1.28;
      // Arms reach smoothly forward outside thighs with zero overlap
      lSh.rotation.set(-depth * 1.25, 0, 0.22);
      rSh.rotation.set(-depth * 1.25, 0, -0.22);
    } else if (exerciseId === 'lunge') {
      const stepWave = Math.sin(rad);
      const dip = Math.abs(stepWave);
      pelvis.position.y = 0.917 - dip * 0.185;
      torso.rotation.x = dip * 0.09;

      if (stepWave >= 0) {
        lHip.rotation.x = -dip * 0.78;
        lKnee.rotation.x = dip * 0.96;
        rHip.rotation.x = dip * 0.5;
        rKnee.rotation.x = dip * 0.68;
        rSh.rotation.x = -dip * 0.45;
        lSh.rotation.x = dip * 0.24;
      } else {
        rHip.rotation.x = -dip * 0.78;
        rKnee.rotation.x = dip * 0.96;
        lHip.rotation.x = dip * 0.5;
        lKnee.rotation.x = dip * 0.68;
        lSh.rotation.x = -dip * 0.45;
        rSh.rotation.x = dip * 0.24;
      }
    } else if (exerciseId === 'wall_pushup') {
      const press = (1 - Math.cos(rad)) * 0.5;
      pelvis.rotation.x = 0.12 + press * 0.24;
      pelvis.position.z = -0.16 + press * 0.1;
      pelvis.position.y = 0.91 - press * 0.025;
      lSh.rotation.set(-1.32 + press * 0.22, 0.15, 0.22 + press * 0.24);
      rSh.rotation.set(-1.32 + press * 0.22, -0.15, -0.22 - press * 0.24);
      lEl.rotation.x = -0.22 - press * 0.92;
      rEl.rotation.x = -0.22 - press * 0.92;
    } else if (exerciseId === 'march') {
      const swing = Math.sin(rad);
      const liftL = Math.max(0, swing);
      const liftR = Math.max(0, -swing);
      pelvis.position.y = 0.917 + Math.abs(swing) * 0.028;
      lHip.rotation.x = -liftL * 0.88;
      lKnee.rotation.x = liftL * 1.18;
      rHip.rotation.x = -liftR * 0.88;
      rKnee.rotation.x = liftR * 1.18;
      lSh.rotation.x = swing * 0.52;
      rSh.rotation.x = -swing * 0.52;
      lEl.rotation.x = -0.7;
      rEl.rotation.x = -0.7;
    } else if (exerciseId === 'arm_circles') {
      lSh.rotation.set(Math.sin(rad) * 0.42, Math.cos(rad) * 0.22, 1.38 + Math.cos(rad) * 0.26);
      rSh.rotation.set(Math.sin(rad) * 0.42, -Math.cos(rad) * 0.22, -1.38 - Math.cos(rad) * 0.26);
      lEl.rotation.x = -0.08;
      rEl.rotation.x = -0.08;
      torso.rotation.x = Math.sin(rad) * 0.035;
    } else if (exerciseId === 'stretch') {
      const sway = Math.sin(rad);
      const overhead = Math.min(1, 0.65 + (1 - Math.cos(rad)) * 0.35);
      torso.rotation.z = sway * 0.22;
      lSh.rotation.set(0, 0, overhead * 2.65);
      rSh.rotation.set(0, 0, -overhead * 2.65);
      lEl.rotation.z = -0.18;
      rEl.rotation.z = 0.18;
    }
  });

  const renderHand = (side: 'left' | 'right') => {
    const thumbSign = side === 'left' ? -1 : 1; // Thumbs face medially/forward cleanly in anatomical neutral
    return (
      <group position={[0, -0.245, 0]}>
        {/* Seamless wrist sphere */}
        <mesh castShadow>
          <sphereGeometry args={[0.027, 14, 14]} />
          <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
        </mesh>

        {/* Watch on Left Wrist (strap + dial clearly visible on outer +X wrist) */}
        {side === 'left' && (
          <group position={[0, 0.022, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.0305, 0.0305, 0.02, 18]} />
              <meshStandardMaterial color={PALETTE.watchBand} roughness={0.5} />
            </mesh>
            <mesh position={[0.027, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.014, 0.014, 0.008, 16]} />
              <meshStandardMaterial color={PALETTE.watchFace} metalness={0.35} roughness={0.3} />
            </mesh>
          </group>
        )}

        {/* Rounded Palm */}
        <mesh position={[0, -0.036, 0.004]} scale={[0.62, 1.0, 0.42]} castShadow>
          <sphereGeometry args={[0.043, 16, 16]} />
          <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
        </mesh>

        {/* Tapered Joined Fingers */}
        <mesh position={[0, -0.075, 0.006]} scale={[0.56, 0.9, 0.36]} castShadow>
          <capsuleGeometry args={[0.032, 0.036, 8, 12]} />
          <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
        </mesh>

        {/* Distinct Angled Thumb */}
        <mesh
          position={[thumbSign * 0.028, -0.036, 0.024]}
          rotation={[0.45, 0, thumbSign * -0.58]}
          castShadow
        >
          <capsuleGeometry args={[0.011, 0.03, 8, 10]} />
          <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
        </mesh>
      </group>
    );
  };

  const renderShoe = () => (
    <group position={[0, -0.4, 0]}>
      {/* Ankle ball + low athletic sock collar */}
      <mesh castShadow>
        <sphereGeometry args={[0.032, 16, 16]} />
        <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
      </mesh>
      <mesh position={[0, -0.018, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.038, 0.036, 18]} />
        <meshStandardMaterial color={PALETTE.sock} roughness={0.8} />
      </mesh>

      {/* Running Shoe Assembly (aligned along +Z forward) */}
      <group position={[0, -0.056, 0.036]}>
        {/* Sculpted EVA Midsole */}
        <mesh position={[0, -0.008, 0.005]} scale={[0.92, 0.38, 1.85]} castShadow receiveShadow>
          <capsuleGeometry args={[0.048, 0.032, 8, 16]} />
          <meshStandardMaterial color={PALETTE.shoeSole} roughness={0.6} />
        </mesh>

        {/* Dark Tread Outsole bottom */}
        <mesh position={[0, -0.024, 0.005]} scale={[0.9, 0.14, 1.82]} receiveShadow>
          <capsuleGeometry args={[0.048, 0.032, 8, 16]} />
          <meshStandardMaterial color={PALETTE.shoeOutsole} roughness={0.9} />
        </mesh>

        {/* Grey Mesh Shoe Upper */}
        <mesh position={[0, 0.01, -0.002]} scale={[0.85, 0.58, 1.72]} castShadow>
          <sphereGeometry args={[0.048, 18, 18]} />
          <meshStandardMaterial color={PALETTE.shoeUpper} roughness={0.75} />
        </mesh>

        {/* Rounded Toe Box */}
        <mesh position={[0, 0.004, 0.068]} scale={[0.82, 0.45, 0.9]} castShadow>
          <sphereGeometry args={[0.045, 16, 16]} />
          <meshStandardMaterial color={PALETTE.shoeUpper} roughness={0.7} />
        </mesh>

        {/* Teal Side Trim & Heel Accent */}
        <mesh position={[0, 0.016, -0.052]} scale={[0.88, 0.56, 0.6]} castShadow>
          <sphereGeometry args={[0.046, 16, 16]} />
          <meshStandardMaterial color={PALETTE.teal} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.006, 0.008]} scale={[0.9, 0.22, 1.1]} castShadow>
          <boxGeometry args={[0.084, 0.05, 0.09]} />
          <meshStandardMaterial color={PALETTE.teal} roughness={0.45} />
        </mesh>
      </group>
    </group>
  );

  return (
    <group>
      {/* Root Pelvis / Navy Athletic Shorts */}
      <group ref={pelvisRef} position={[0, 0.917, 0]}>
        <mesh geometry={geometries.pelvisGeom} castShadow receiveShadow>
          <meshStandardMaterial color={PALETTE.shorts} roughness={0.75} />
        </mesh>

        {/* Subtle Teal Waistband Trim */}
        <mesh position={[0, 0.105, 0]} scale={[1.06, 1.0, 0.76]} castShadow>
          <cylinderGeometry args={[0.135, 0.135, 0.02, 24]} />
          <meshStandardMaterial color={PALETTE.teal} roughness={0.5} />
        </mesh>

        {/* Torso + Chest + Neck + Head + Arms */}
        <group ref={torsoRef} position={[0, 0.105, 0]}>
          {/* Dark Grey T-Shirt Torso */}
          <mesh geometry={geometries.torsoGeom} castShadow receiveShadow>
            <meshStandardMaterial color={PALETTE.shirt} roughness={0.75} />
          </mesh>

          {/* Subtle Teal Crew-Neck Collar Trim */}
          <mesh position={[0, 0.448, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.068, 0.012, 12, 24]} />
            <meshStandardMaterial color={PALETTE.teal} roughness={0.5} />
          </mesh>

          {/* Neck */}
          <mesh position={[0, 0.495, 0.004]} castShadow>
            <cylinderGeometry args={[0.048, 0.058, 0.105, 18]} />
            <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
          </mesh>

          {/* Head Assembly (facing +Z, natural face + ears + short black hair) */}
          <group position={[0, 0.625, 0.008]}>
            {/* Cranium */}
            <mesh scale={[0.91, 1.06, 0.96]} castShadow>
              <sphereGeometry args={[0.108, 28, 28]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>
            {/* Subtle Jaw / Chin Contour */}
            <mesh position={[0, -0.048, 0.016]} scale={[0.76, 0.74, 0.8]} castShadow>
              <sphereGeometry args={[0.08, 20, 20]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>

            {/* Ears */}
            <mesh position={[0.097, -0.004, -0.005]} scale={[0.32, 0.64, 0.45]} castShadow>
              <sphereGeometry args={[0.032, 14, 14]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.6} />
            </mesh>
            <mesh position={[-0.097, -0.004, -0.005]} scale={[0.32, 0.64, 0.45]} castShadow>
              <sphereGeometry args={[0.032, 14, 14]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.6} />
            </mesh>

            {/* Short Black Hair (crown & back/sides only, forehead & eyes completely open) */}
            <mesh position={[0, 0.042, -0.014]} scale={[0.94, 0.78, 0.96]} castShadow>
              <sphereGeometry args={[0.107, 26, 26]} />
              <meshStandardMaterial color={PALETTE.hair} roughness={0.82} />
            </mesh>
            <mesh position={[0, -0.002, -0.038]} scale={[0.92, 0.82, 0.76]} castShadow>
              <sphereGeometry args={[0.101, 22, 22]} />
              <meshStandardMaterial color={PALETTE.hair} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0.088, 0.015]} scale={[0.85, 0.36, 0.78]} castShadow>
              <sphereGeometry args={[0.085, 20, 20]} />
              <meshStandardMaterial color={PALETTE.hair} roughness={0.82} />
            </mesh>

            {/* Eyes (Left & Right) */}
            {[-0.034, 0.034].map((eyeX, idx) => (
              <group key={idx} position={[eyeX, 0.008, 0.095]}>
                {/* Sclera */}
                <mesh scale={[1.15, 0.82, 0.55]}>
                  <sphereGeometry args={[0.013, 14, 14]} />
                  <meshStandardMaterial color={PALETTE.sclera} roughness={0.3} />
                </mesh>
                {/* Iris / Pupil */}
                <mesh position={[0, 0, 0.005]}>
                  <sphereGeometry args={[0.0075, 12, 12]} />
                  <meshStandardMaterial color={PALETTE.iris} roughness={0.2} />
                </mesh>
                {/* Eyebrow */}
                <mesh
                  position={[0, 0.02, -0.002]}
                  rotation={[0, 0, eyeX > 0 ? -0.1 : 0.1]}
                  scale={[1.4, 0.32, 0.45]}
                >
                  <capsuleGeometry args={[0.009, 0.012, 6, 8]} />
                  <meshStandardMaterial color={PALETTE.eyebrow} roughness={0.8} />
                </mesh>
              </group>
            ))}

            {/* Nose */}
            <mesh position={[0, -0.012, 0.105]} rotation={[-0.25, 0, 0]} scale={[0.7, 1.0, 0.85]}>
              <capsuleGeometry args={[0.009, 0.018, 8, 10]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>

            {/* Natural Smile Mouth */}
            <mesh position={[0, -0.043, 0.097]} rotation={[0.15, 0, Math.PI]}>
              <torusGeometry args={[0.019, 0.004, 10, 20, Math.PI * 0.72]} />
              <meshStandardMaterial color={PALETTE.lips} roughness={0.6} />
            </mesh>
          </group>

          {/* Left Arm */}
          <group ref={leftShoulderRef} position={[0.205, 0.4, 0]}>
            {/* Rounded Shoulder Joint (T-shirt sleeve top) */}
            <mesh castShadow>
              <sphereGeometry args={[0.056, 18, 18]} />
              <meshStandardMaterial color={PALETTE.shirt} roughness={0.75} />
            </mesh>
            {/* Sleeve */}
            <mesh geometry={geometries.sleeveGeom} castShadow>
              <meshStandardMaterial color={PALETTE.shirt} roughness={0.75} />
            </mesh>
            {/* Teal Sleeve Cuff Trim */}
            <mesh position={[0, -0.132, 0]} castShadow>
              <cylinderGeometry args={[0.0545, 0.054, 0.016, 20]} />
              <meshStandardMaterial color={PALETTE.teal} roughness={0.5} />
            </mesh>
            {/* Lower Upper-Arm Skin */}
            <mesh geometry={geometries.upperArmSkinGeom} castShadow>
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>

            {/* Left Elbow + Forearm + Watch + Hand */}
            <group ref={leftElbowRef} position={[0, -0.27, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.037, 16, 16]} />
                <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
              </mesh>
              <mesh geometry={geometries.forearmGeom} castShadow>
                <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
              </mesh>
              {renderHand('left')}
            </group>
          </group>

          {/* Right Arm */}
          <group ref={rightShoulderRef} position={[-0.205, 0.4, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.056, 18, 18]} />
              <meshStandardMaterial color={PALETTE.shirt} roughness={0.75} />
            </mesh>
            <mesh geometry={geometries.sleeveGeom} castShadow>
              <meshStandardMaterial color={PALETTE.shirt} roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.132, 0]} castShadow>
              <cylinderGeometry args={[0.0545, 0.054, 0.016, 20]} />
              <meshStandardMaterial color={PALETTE.teal} roughness={0.5} />
            </mesh>
            <mesh geometry={geometries.upperArmSkinGeom} castShadow>
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>

            <group ref={rightElbowRef} position={[0, -0.27, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.037, 16, 16]} />
                <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
              </mesh>
              <mesh geometry={geometries.forearmGeom} castShadow>
                <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
              </mesh>
              {renderHand('right')}
            </group>
          </group>
        </group>

        {/* Left Leg */}
        <group ref={leftHipRef} position={[0.095, -0.02, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.077, 18, 18]} />
            <meshStandardMaterial color={PALETTE.shorts} roughness={0.75} />
          </mesh>
          <mesh geometry={geometries.shortsLegGeom} castShadow>
            <meshStandardMaterial color={PALETTE.shorts} roughness={0.75} />
          </mesh>
          <mesh geometry={geometries.thighSkinGeom} castShadow>
            <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
          </mesh>

          <group ref={leftKneeRef} position={[0, -0.41, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.047, 18, 18]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>
            <mesh geometry={geometries.shinGeom} castShadow>
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>
            {renderShoe()}
          </group>
        </group>

        {/* Right Leg */}
        <group ref={rightHipRef} position={[-0.095, -0.02, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.077, 18, 18]} />
            <meshStandardMaterial color={PALETTE.shorts} roughness={0.75} />
          </mesh>
          <mesh geometry={geometries.shortsLegGeom} castShadow>
            <meshStandardMaterial color={PALETTE.shorts} roughness={0.75} />
          </mesh>
          <mesh geometry={geometries.thighSkinGeom} castShadow>
            <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
          </mesh>

          <group ref={rightKneeRef} position={[0, -0.41, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.047, 18, 18]} />
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>
            <mesh geometry={geometries.shinGeom} castShadow>
              <meshStandardMaterial color={PALETTE.skin} roughness={0.55} />
            </mesh>
            {renderShoe()}
          </group>
        </group>
      </group>

      {/* Guide wall prop for Wall Push-Up (aligned to reach without clipping face/hands) */}
      {exerciseId === 'wall_pushup' && (
        <mesh position={[0, 1.1, 0.44]} receiveShadow>
          <boxGeometry args={[1.45, 2.2, 0.06]} />
          <meshStandardMaterial color="#94a3b8" transparent opacity={0.28} />
        </mesh>
      )}
    </group>
  );
};

export const FitnessCoachScene: React.FC<CoachSceneProps> = ({
  exerciseId,
  cycleSeconds,
  isPlaying,
  resetSignal,
  onPhaseChange,
}) => {
  return (
    <Canvas
      shadows
      camera={{ position: [0.75, 1.25, 3.25], fov: 40 }}
      className="w-full h-full touch-none"
    >
      <color attach="background" args={['#eef2f6']} />
      <hemisphereLight args={['#ffffff', '#cbd5e1', 0.8]} />
      <ambientLight intensity={0.45} />
      <directionalLight
        position={[2.8, 4.8, 3.8]}
        intensity={1.15}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-2.6, 2.4, -2.2]} intensity={0.45} color="#ccfbf1" />

      <ArticulatedHumanCoach
        exerciseId={exerciseId}
        cycleSeconds={cycleSeconds}
        isPlaying={isPlaying}
        resetSignal={resetSignal}
        onPhaseChange={onPhaseChange}
      />

      {/* Soft Studio Exercise Mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <circleGeometry args={[1.15, 56]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
      </mesh>
      <ContactShadows position={[0, 0.005, 0]} opacity={0.35} scale={3.4} blur={2.1} far={2.4} />

      <OrbitControls
        enablePan={false}
        target={[0, 0.96, 0]}
        minDistance={2.1}
        maxDistance={5.0}
        maxPolarAngle={Math.PI / 2 - 0.04}
      />
    </Canvas>
  );
};
