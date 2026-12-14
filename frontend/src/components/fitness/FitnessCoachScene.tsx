import React, { useEffect, useRef } from 'react';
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

const ArticulatedCoachFigure: React.FC<HumanoidProps> = ({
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

    // Reset baseline neutral standing pose (pelvis sits at y=0.92 above floor)
    pelvis.position.set(0, 0.92, 0);
    pelvis.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    lSh.rotation.set(0, 0, 0.12);
    rSh.rotation.set(0, 0, -0.12);
    lEl.rotation.set(-0.15, 0, 0);
    rEl.rotation.set(-0.15, 0, 0);
    lHip.rotation.set(0, 0, 0);
    rHip.rotation.set(0, 0, 0);
    lKnee.rotation.set(0, 0, 0);
    rKnee.rotation.set(0, 0, 0);

    if (exerciseId === 'squat') {
      const depth = (1 - Math.cos(rad)) * 0.5; // 0 -> 1 -> 0
      pelvis.position.y = 0.92 - depth * 0.34;
      pelvis.position.z = -depth * 0.08;
      torso.rotation.x = depth * 0.35;
      lHip.rotation.x = -depth * 1.15;
      rHip.rotation.x = -depth * 1.15;
      lKnee.rotation.x = depth * 1.3;
      rKnee.rotation.x = depth * 1.3;
      lSh.rotation.set(-depth * 1.25, 0, 0.15);
      rSh.rotation.set(-depth * 1.25, 0, -0.15);
    } else if (exerciseId === 'lunge') {
      const stepWave = Math.sin(rad); // -1..+1 alternating sides
      const dip = Math.abs(stepWave);
      pelvis.position.y = 0.92 - dip * 0.24;
      torso.rotation.x = dip * 0.1;

      if (stepWave >= 0) {
        lHip.rotation.x = -dip * 0.85;
        lKnee.rotation.x = dip * 1.05;
        rHip.rotation.x = dip * 0.55;
        rKnee.rotation.x = dip * 0.75;
        rSh.rotation.x = -dip * 0.45;
        lSh.rotation.x = dip * 0.25;
      } else {
        rHip.rotation.x = -dip * 0.85;
        rKnee.rotation.x = dip * 1.05;
        lHip.rotation.x = dip * 0.55;
        lKnee.rotation.x = dip * 0.75;
        lSh.rotation.x = -dip * 0.45;
        rSh.rotation.x = dip * 0.25;
      }
    } else if (exerciseId === 'wall_pushup') {
      const press = (1 - Math.cos(rad)) * 0.5; // 0 = upright near wall, 1 = leaned in
      pelvis.rotation.x = 0.14 + press * 0.28;
      pelvis.position.z = -0.18 + press * 0.12;
      pelvis.position.y = 0.91 - press * 0.03;
      lSh.rotation.set(-1.35 + press * 0.2, 0.2, 0.18 + press * 0.28);
      rSh.rotation.set(-1.35 + press * 0.2, -0.2, -0.18 - press * 0.28);
      lEl.rotation.x = -0.25 - press * 1.05;
      rEl.rotation.x = -0.25 - press * 1.05;
    } else if (exerciseId === 'march') {
      const swing = Math.sin(rad);
      const liftL = Math.max(0, swing);
      const liftR = Math.max(0, -swing);
      pelvis.position.y = 0.92 + Math.abs(swing) * 0.03;
      lHip.rotation.x = -liftL * 0.95;
      lKnee.rotation.x = liftL * 1.25;
      rHip.rotation.x = -liftR * 0.95;
      rKnee.rotation.x = liftR * 1.25;
      lSh.rotation.x = swing * 0.55;
      rSh.rotation.x = -swing * 0.55;
      lEl.rotation.x = -0.75;
      rEl.rotation.x = -0.75;
    } else if (exerciseId === 'arm_circles') {
      lSh.rotation.set(Math.sin(rad) * 0.45, Math.cos(rad) * 0.25, 1.38 + Math.cos(rad) * 0.28);
      rSh.rotation.set(Math.sin(rad) * 0.45, -Math.cos(rad) * 0.25, -1.38 - Math.cos(rad) * 0.28);
      lEl.rotation.x = -0.1;
      rEl.rotation.x = -0.1;
      torso.rotation.x = Math.sin(rad) * 0.04;
    } else if (exerciseId === 'stretch') {
      const sway = Math.sin(rad);
      const overhead = Math.min(1, 0.65 + (1 - Math.cos(rad)) * 0.35);
      torso.rotation.z = sway * 0.26;
      lSh.rotation.set(0, 0, overhead * 2.65);
      rSh.rotation.set(0, 0, -overhead * 2.65);
      lEl.rotation.z = -0.2;
      rEl.rotation.z = 0.2;
    }
  });

  const skinColor = '#f4b58f';
  const topColor = '#f97316';
  const shortsColor = '#1e293b';
  const shoeColor = '#ea580c';

  return (
    <group>
      {/* Pelvis / Root */}
      <group ref={pelvisRef} position={[0, 0.92, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.3, 0.14, 0.18]} />
          <meshStandardMaterial color={shortsColor} roughness={0.6} />
        </mesh>

        {/* Torso + Head */}
        <group ref={torsoRef} position={[0, 0.08, 0]}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <boxGeometry args={[0.34, 0.44, 0.2]} />
            <meshStandardMaterial color={topColor} roughness={0.5} />
          </mesh>

          {/* Neck & Head */}
          <mesh position={[0, 0.5, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.06, 0.1, 14]} />
            <meshStandardMaterial color={skinColor} />
          </mesh>
          <mesh position={[0, 0.65, 0]} castShadow>
            <sphereGeometry args={[0.125, 24, 24]} />
            <meshStandardMaterial color={skinColor} roughness={0.5} />
          </mesh>
          {/* Minimal headband indicator so facing direction is always clear */}
          <mesh position={[0, 0.69, 0]} castShadow>
            <cylinderGeometry args={[0.128, 0.128, 0.04, 24]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>

          {/* Left Arm */}
          <group ref={leftShoulderRef} position={[0.22, 0.41, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.045, 0.2, 8, 12]} />
              <meshStandardMaterial color={topColor} />
            </mesh>
            <group ref={leftElbowRef} position={[0, -0.28, 0]}>
              <mesh position={[0, -0.13, 0]} castShadow>
                <capsuleGeometry args={[0.038, 0.19, 8, 12]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
            </group>
          </group>

          {/* Right Arm */}
          <group ref={rightShoulderRef} position={[-0.22, 0.41, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.045, 0.2, 8, 12]} />
              <meshStandardMaterial color={topColor} />
            </mesh>
            <group ref={rightElbowRef} position={[0, -0.28, 0]}>
              <mesh position={[0, -0.13, 0]} castShadow>
                <capsuleGeometry args={[0.038, 0.19, 8, 12]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
            </group>
          </group>
        </group>

        {/* Left Leg */}
        <group ref={leftHipRef} position={[0.095, -0.04, 0]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <capsuleGeometry args={[0.06, 0.3, 8, 14]} />
            <meshStandardMaterial color={shortsColor} />
          </mesh>
          <group ref={leftKneeRef} position={[0, -0.43, 0]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <capsuleGeometry args={[0.048, 0.3, 8, 14]} />
              <meshStandardMaterial color={skinColor} />
            </mesh>
            <mesh position={[0, -0.41, 0.05]} castShadow>
              <boxGeometry args={[0.1, 0.07, 0.2]} />
              <meshStandardMaterial color={shoeColor} />
            </mesh>
          </group>
        </group>

        {/* Right Leg */}
        <group ref={rightHipRef} position={[-0.095, -0.04, 0]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <capsuleGeometry args={[0.06, 0.3, 8, 14]} />
            <meshStandardMaterial color={shortsColor} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.43, 0]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <capsuleGeometry args={[0.048, 0.3, 8, 14]} />
              <meshStandardMaterial color={skinColor} />
            </mesh>
            <mesh position={[0, -0.41, 0.05]} castShadow>
              <boxGeometry args={[0.1, 0.07, 0.2]} />
              <meshStandardMaterial color={shoeColor} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Guide wall prop for Wall Push-Up */}
      {exerciseId === 'wall_pushup' && (
        <mesh position={[0, 1.15, 0.62]} receiveShadow>
          <boxGeometry args={[1.5, 2.3, 0.08]} />
          <meshStandardMaterial color="#cbd5e1" transparent opacity={0.35} />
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
      camera={{ position: [0.9, 1.45, 2.8], fov: 42 }}
      className="w-full h-full touch-none"
    >
      <color attach="background" args={['#f8fafc']} />
      <ambientLight intensity={0.75} />
      <directionalLight
        position={[3, 5, 4]}
        intensity={1.25}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <pointLight position={[-2.5, 2.5, -1]} intensity={0.45} color="#fed7aa" />

      <ArticulatedCoachFigure
        exerciseId={exerciseId}
        cycleSeconds={cycleSeconds}
        isPlaying={isPlaying}
        resetSignal={resetSignal}
        onPhaseChange={onPhaseChange}
      />

      {/* Exercise Studio Mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <circleGeometry args={[1.15, 48]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
      </mesh>
      <ContactShadows position={[0, 0.01, 0]} opacity={0.35} scale={3.5} blur={1.8} />

      <OrbitControls
        enablePan={false}
        target={[0, 0.95, 0]}
        minDistance={1.9}
        maxDistance={5.0}
        maxPolarAngle={Math.PI / 2 - 0.04}
      />
    </Canvas>
  );
};
