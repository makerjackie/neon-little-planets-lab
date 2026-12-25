import { Vector3, type Scene, type Mesh, type ShaderMaterial, type DirectionalLight } from 'three';
import { parallelTransport, sphereTangent } from './sphere';

/** Keep a flattering high three-quarter twilight moonlight key angle across both sides of the
 * planet so architectural eaves, roof bevels, pier posts and cast shadows stay sculpted and legible
 * without plunging half the harbor into pitch black. */
export function createPlanetLighting(scene: Scene, sunlight?: DirectionalLight) {
  const lights = new Set<Vector3>();
  scene.traverse(object => {
    const mesh = object as Mesh;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(material as ShaderMaterial)?.isShaderMaterial) continue;
      const uniforms = (material as ShaderMaterial).uniforms;
      for (const name of ['uLightPosition', 'lightPosition']) {
        const value = uniforms[name]?.value;
        if (value?.isVector3) lights.add(value);
      }
    }
  });
  if (sunlight) lights.add(sunlight.position);
  const right = new Vector3(), target = new Vector3(), heading = new Vector3(), previousNormal = new Vector3();
  const shadowUp = new Vector3();
  let initialized = false, hour = 19.2;

  const seedFrame = (normal: Vector3, forward: Vector3) => {
    heading.copy(sphereTangent(normal, forward));
    previousNormal.copy(normal);
    initialized = true;
  };

  const aim = (position: Vector3, normal: Vector3) => {
    right.crossVectors(heading, normal).normalize();
    const angle = ((hour - 6) / 12) * Math.PI;
    const lateral = Math.cos(angle);
    // High three-quarter moonlight angle (~54 deg elevation) from the moonward / lighthouse flank
    const sideSign = lateral <= 0 ? 1 : -1;
    const heightLift = 44 + 8 * Math.abs(Math.sin(angle));
    const sideOffset = 27 * sideSign * (0.72 + 0.28 * Math.abs(lateral));
    const frontOffset = 15;
    target.copy(position)
      .addScaledVector(normal, heightLift)
      .addScaledVector(right, sideOffset)
      .addScaledVector(heading, frontOffset);
    // Keep shadow camera up orthogonal to the high key light ray to avoid lookAt singularity
    shadowUp.copy(heading).normalize();
  };

  return {
    setHour(value: number) { hour = value; },
    reset(position: Vector3, normal: Vector3, forward: Vector3) {
      seedFrame(normal, forward);
      aim(position, normal);
      for (const light of lights) light.copy(target);
      if (sunlight) {
        sunlight.target.position.copy(position);
        sunlight.shadow.camera.up.copy(shadowUp);
        sunlight.target.updateMatrixWorld();
      }
    },
    update(position: Vector3, normal: Vector3, forward: Vector3, dt: number) {
      if (!initialized) seedFrame(normal, forward);
      else heading.copy(parallelTransport(heading, previousNormal, normal));
      previousNormal.copy(normal);
      aim(position, normal);
      const amount = 1 - Math.exp(-Math.max(0, dt) * 3);
      for (const light of lights) light.lerp(target, amount);
      if (sunlight) {
        sunlight.target.position.lerp(position, amount);
        sunlight.shadow.camera.up.copy(shadowUp);
        sunlight.target.updateMatrixWorld();
      }
    },
  };
}
