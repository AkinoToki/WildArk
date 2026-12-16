// World-space phase shared by the lake, grass, banners, steam and grass fires.
// Advect on the landscape clock so a passing gust stays aligned across a shore.
export const highlandWind = `
  float gustLane(vec2 xz, float seconds) {
    return dot(xz, vec2(.42, -.24)) - seconds * .8;
  }
  vec2 highlandFlow(vec2 xz, float seconds) {
    return vec2(.8, -.6) * (1. + .34 * sin(gustLane(xz, seconds)));
  }
`;
