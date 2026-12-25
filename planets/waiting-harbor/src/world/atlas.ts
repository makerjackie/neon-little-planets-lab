import { DataTexture, LinearFilter, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';

/** Procedural white-corner fallback atlas texture.
 * Works identically in Node tests and WebGL browsers with zero network requests or 404s.
 * Untextured geometry samples UV (0, 0), which is solid opaque white (255, 255, 255, 255). */
function createFallbackAtlas(): Texture {
  const size = 4;
  const data = new Uint8Array(size * size * 4);
  data.fill(255);
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export const atlasTexture: Texture = createFallbackAtlas();

/** Resolves immediately with the procedural white-corner fallback atlas (no 404 fetch). */
export async function loadAtlas(onReady?: (texture: Texture) => void): Promise<boolean> {
  onReady?.(atlasTexture);
  return true;
}
