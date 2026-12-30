// Water-column thickness in metres. Use surveyed vertex heights for the
// valley and an analytic cross-section for the old flat playable aprons.
float waDepth(float surfaceY, float bedY) {
  return max(0.,surfaceY-bedY);
}

// Two broken contours follow a signed distance to dry land or an obstruction.
// Resolve the wider front first. Both go quiet beyond the last half metre
// of water and when the whole shoreline is smaller than a pixel.
float waShoreWash(float bank, float depth, float phase, float wash, float pixel) {
  float crest=.15+.071*sin(phase)+.105*(wash-.5);
  float broad=1.-smoothstep(.027,.099+min(.18,pixel),abs(bank-crest));
  float back=1.-smoothstep(.013,.058+min(.12,pixel),abs(bank-crest-.198-.048*sin(phase*.81)));
  float dapple=smoothstep(.19,.77,wash+.21*sin(phase*.62));
  float shallows=1.-smoothstep(.31,.45,depth);
  float fade=1.-smoothstep(.12,.71,pixel);
  return (.89*broad+.47*back*fade)*(.19+.81*dapple)*fade*shallows;
}
