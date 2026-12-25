export interface AtlasRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  aspect: number;
}

export const WHITE_RECT: AtlasRect = { u0: 0, v0: 0, u1: 0.25, v1: 0.25, aspect: 1 };
