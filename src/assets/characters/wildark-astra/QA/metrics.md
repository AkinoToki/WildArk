# Retopology QA - WA_Astra

**Overall gates: FAIL**

## Counts
- verts 25973, edges 53747, faces 27834 (quads 22401, tris 5433, ngons 0, quad ratio 0.8048)
- components 145, boundary loops 106, Euler 60
- poles 7047 | interior valence {3: 144, 4: 21230, 5: 1901, 6: 709, 7: 215, 8: 109, 9: 46, 10: 10, 11: 4, 12: 2, 13: 1, 14: 1, 19: 4, 22: 1, 24: 2, 29: 1, 43: 1, 46: 1} | boundary valence {2: 199, 3: 1101, 4: 134, 5: 101, 6: 32, 7: 14, 8: 4, 9: 2, 10: 2, 11: 1, 20: 1} | max pole cluster 419

## Edge flow
- paths 18390 (closed loops 1125), samples 36482
- high-frequency wobble p95 43.410 deg, max 270.314 deg
- curvature change p95 50.978 deg; zig-zag ratio 0.0952
- spacing ratio along paths p95 3.091

## Quads
- all: SJ min 0.311, SJ p05 0.755, angle dev p95 39.232
- regular: angle dev p95 32.646, aspect p95 7.236, ortho |cos| p95 0.359, opposite-edge angle p95 35.156
- density: neighbour area ratio p95 4.642

## Regions
| region | faces | tris | poles | SJ min | wobble p95 | zig-zag | spacing p95 |
|---|---|---|---|---|---|---|---|
| mixamorig:Hips | 1966 | 274 | 391 | 0.320 | 37.637 | 0.099 | 1.736 |
| mixamorig:Spine | 4778 | 606 | 844 | 0.320 | 40.551 | 0.113 | 2.325 |
| mixamorig:Spine1 | 3792 | 453 | 694 | 0.326 | 41.161 | 0.126 | 2.789 |
| mixamorig:Spine2 | 6463 | 1140 | 1697 | 0.311 | 40.808 | 0.125 | 3.000 |
| mixamorig:Neck | 790 | 231 | 315 | 0.394 | 47.289 | 0.093 | 4.320 |
| mixamorig:Head | 5259 | 1161 | 1693 | 0.377 | 38.158 | 0.051 | 3.786 |
| mixamorig:LeftShoulder | 911 | 106 | 170 | 0.401 | 35.645 | 0.129 | 2.723 |
| mixamorig:LeftArm | 688 | 47 | 90 | 0.540 | 29.493 | 0.120 | 1.949 |
| mixamorig:LeftForeArm | 752 | 140 | 137 | 0.350 | 29.113 | 0.074 | 3.202 |
| mixamorig:LeftHand | 667 | 89 | 160 | 0.408 | 23.138 | 0.107 | 1.923 |
| mixamorig:LeftHandIndex1 | 329 | 33 | 62 | 0.484 | 19.029 | 0.107 | 1.732 |
| mixamorig:RightShoulder | 927 | 116 | 185 | 0.320 | 37.232 | 0.123 | 2.715 |
| mixamorig:RightArm | 703 | 55 | 103 | 0.573 | 30.160 | 0.107 | 1.987 |
| mixamorig:RightForeArm | 752 | 140 | 134 | 0.350 | 30.535 | 0.077 | 3.072 |
| mixamorig:RightHand | 685 | 112 | 198 | 0.392 | 26.097 | 0.119 | 2.229 |
| mixamorig:RightHandIndex1 | 337 | 41 | 84 | 0.568 | 20.094 | 0.107 | 1.748 |
| mixamorig:LeftUpLeg | 301 | 5 | 13 | 0.486 | 14.338 | 0.038 | 2.221 |
| mixamorig:LeftLeg | 184 | 0 | 0 | 0.967 | 8.000 | 0.047 | 2.800 |
| mixamorig:LeftFoot | 970 | 71 | 127 | 0.343 | 57.808 | 0.123 | 5.092 |
| mixamorig:LeftToeBase | 152 | 8 | 14 | 0.670 | 71.578 | 0.141 | 4.539 |
| mixamorig:RightUpLeg | 301 | 5 | 13 | 0.486 | 14.160 | 0.036 | 2.221 |
| mixamorig:RightLeg | 184 | 0 | 0 | 0.967 | 10.853 | 0.050 | 2.800 |
| mixamorig:RightFoot | 970 | 68 | 124 | 0.314 | 61.189 | 0.125 | 5.320 |
| mixamorig:RightToeBase | 151 | 6 | 11 | 0.314 | 89.882 | 0.153 | 4.917 |
| WA_Tuft_C_01 | 46 | 12 | 26 | 0.808 | 133.975 | 0.080 | 1.506 |
| WA_Tuft_C_02 | 30 | 4 | 11 | 0.952 | 138.031 | 0.148 | 1.470 |
| WA_Tuft_C_03 | 29 | 3 | 5 | 0.926 | 150.033 | 0.179 | 1.475 |
| WA_Hood_C_01 | 377 | 47 | 84 | 0.729 | 23.096 | 0.109 | 2.673 |
| WA_Pendant_L_01 | 751 | 200 | 265 | 0.332 | 53.903 | 0.195 | 3.697 |
| WA_Bow_C_01 | 138 | 25 | 36 | 0.498 | 50.498 | 0.160 | 19.332 |
| WA_Bob_B_01 | 495 | 112 | 170 | 0.566 | 95.570 | 0.053 | 5.342 |
| WA_Bob_B_02 | 323 | 60 | 104 | 0.566 | 97.048 | 0.063 | 5.047 |
| WA_Fringe_L_01 | 422 | 88 | 147 | 0.720 | 37.441 | 0.036 | 2.168 |
| WA_Fringe_L_02 | 217 | 51 | 72 | 0.683 | 43.327 | 0.039 | 1.889 |
| WA_Bob_L_01 | 552 | 103 | 187 | 0.649 | 84.820 | 0.047 | 3.595 |
| WA_Bob_L_02 | 389 | 95 | 143 | 0.649 | 82.892 | 0.053 | 3.171 |
| WA_Ribbon_L_01 | 113 | 13 | 32 | 0.412 | 54.438 | 0.116 | 24.873 |
| WA_Ribbon_L_02 | 102 | 16 | 28 | 0.412 | 40.872 | 0.160 | 18.994 |
| WA_Crystal_OuterL_01 | 256 | 24 | 38 | 0.334 | 48.815 | 0.149 | 1.632 |
| WA_Crystal_OuterL_02 | 593 | 380 | 366 | 0.382 | 82.019 | 0.037 | 3.610 |
| WA_Crystal_InnerL_01 | 270 | 38 | 51 | 0.357 | 32.928 | 0.129 | 1.424 |
| WA_Crystal_InnerL_02 | 562 | 350 | 353 | 0.358 | 52.824 | 0.083 | 3.838 |
| WA_Fringe_R_01 | 349 | 56 | 116 | 0.433 | 33.707 | 0.044 | 3.539 |
| WA_Fringe_R_02 | 196 | 60 | 82 | 0.669 | 42.219 | 0.047 | 1.813 |
| WA_Bob_R_01 | 621 | 143 | 214 | 0.433 | 52.000 | 0.042 | 3.294 |
| WA_Bob_R_02 | 402 | 107 | 157 | 0.437 | 54.623 | 0.049 | 2.592 |
| WA_Ribbon_R_01 | 109 | 11 | 26 | 0.756 | 36.249 | 0.124 | 19.651 |
| WA_Ribbon_R_02 | 101 | 19 | 30 | 0.441 | 38.248 | 0.104 | 15.755 |
| WA_Crystal_OuterR_01 | 623 | 75 | 107 | 0.334 | 50.188 | 0.155 | 1.779 |
| WA_Crystal_OuterR_02 | 592 | 380 | 365 | 0.382 | 91.947 | 0.038 | 4.314 |
| WA_Crystal_InnerR_01 | 284 | 34 | 49 | 0.442 | 38.627 | 0.098 | 1.601 |
| WA_Crystal_InnerR_02 | 559 | 352 | 345 | 0.396 | 76.650 | 0.050 | 3.871 |
| WA_Skirt_FrontL_01 | 204 | 0 | 0 | 0.934 | 29.990 | 0.072 | 1.143 |
| WA_Skirt_FrontL_02 | 272 | 0 | 0 | 0.749 | 53.752 | 0.074 | 2.126 |
| WA_Coat_FrontL_01 | 37 | 0 | 0 | 0.981 | 0.190 | 0.000 | 1.035 |
| WA_Coat_FrontL_02 | 30 | 0 | 0 | 0.981 | 0.227 | 0.000 | 1.999 |
| WA_Skirt_SideFL_01 | 199 | 0 | 0 | 0.927 | 30.826 | 0.052 | 1.171 |
| WA_Skirt_SideFL_02 | 281 | 0 | 0 | 0.749 | 52.738 | 0.049 | 2.126 |
| WA_Coat_SideFL_01 | 77 | 0 | 0 | 0.981 | 0.203 | 0.000 | 1.024 |
| WA_Coat_SideFL_02 | 72 | 0 | 0 | 0.981 | 0.218 | 0.000 | 2.000 |
| WA_Skirt_SideBL_01 | 196 | 0 | 0 | 0.927 | 31.532 | 0.053 | 1.171 |
| WA_Skirt_SideBL_02 | 275 | 0 | 0 | 0.749 | 52.233 | 0.050 | 2.126 |
| WA_Coat_SideBL_01 | 79 | 0 | 0 | 0.990 | 0.195 | 0.000 | 1.024 |
| WA_Coat_SideBL_02 | 77 | 0 | 0 | 0.990 | 0.247 | 0.000 | 2.000 |
| WA_Skirt_BackL_01 | 188 | 0 | 0 | 0.940 | 32.560 | 0.076 | 1.145 |
| WA_Skirt_BackL_02 | 272 | 0 | 0 | 0.749 | 56.261 | 0.075 | 2.127 |
| WA_Coat_BackL_01 | 72 | 0 | 0 | 0.995 | 0.294 | 0.000 | 1.024 |
| WA_Coat_BackL_02 | 66 | 0 | 0 | 0.988 | 0.482 | 0.000 | 1.997 |
| WA_Skirt_BackR_01 | 188 | 0 | 0 | 0.940 | 32.560 | 0.076 | 1.145 |
| WA_Skirt_BackR_02 | 272 | 0 | 0 | 0.749 | 56.261 | 0.075 | 2.127 |
| WA_Coat_BackR_01 | 189 | 24 | 41 | 0.506 | 42.964 | 0.082 | 2.014 |
| WA_Coat_BackR_02 | 66 | 0 | 0 | 0.988 | 0.482 | 0.000 | 1.997 |
| WA_Skirt_SideBR_01 | 196 | 0 | 0 | 0.927 | 31.532 | 0.053 | 1.171 |
| WA_Skirt_SideBR_02 | 275 | 0 | 0 | 0.749 | 52.233 | 0.050 | 2.126 |
| WA_Coat_SideBR_01 | 692 | 124 | 171 | 0.363 | 42.512 | 0.108 | 1.792 |
| WA_Coat_SideBR_02 | 77 | 0 | 0 | 0.990 | 0.247 | 0.000 | 2.000 |
| WA_Skirt_SideFR_01 | 199 | 0 | 0 | 0.927 | 30.826 | 0.052 | 1.171 |
| WA_Skirt_SideFR_02 | 281 | 0 | 0 | 0.749 | 52.738 | 0.049 | 2.126 |
| WA_Coat_SideFR_01 | 919 | 200 | 256 | 0.320 | 43.786 | 0.111 | 1.736 |
| WA_Coat_SideFR_02 | 72 | 0 | 0 | 0.981 | 0.218 | 0.000 | 2.000 |
| WA_Skirt_FrontR_01 | 204 | 0 | 0 | 0.934 | 29.990 | 0.072 | 1.143 |
| WA_Skirt_FrontR_02 | 272 | 0 | 0 | 0.749 | 53.752 | 0.074 | 2.126 |
| WA_Coat_FrontR_01 | 463 | 99 | 134 | 0.326 | 46.563 | 0.115 | 1.784 |
| WA_Coat_FrontR_02 | 30 | 0 | 0 | 0.981 | 0.227 | 0.000 | 1.999 |
| LOOP_KneeUpper_L | 0 | 0 | 0 | n/a | 3.914 | 0.031 | 1.113 |
| LOOP_KneeCenter_L | 0 | 0 | 0 | n/a | 5.072 | 0.000 | 1.098 |
| LOOP_KneeLower_L | 0 | 0 | 0 | n/a | 2.504 | 0.000 | 1.283 |
| LOOP_SockRim_L | 0 | 0 | 0 | n/a | 19.455 | 0.312 | 3.533 |
| LOOP_KneeUpper_R | 0 | 0 | 0 | n/a | 4.040 | 0.031 | 1.114 |
| LOOP_KneeCenter_R | 0 | 0 | 0 | n/a | 5.076 | 0.000 | 1.101 |
| LOOP_KneeLower_R | 0 | 0 | 0 | n/a | 2.659 | 0.000 | 1.283 |
| LOOP_SockRim_R | 0 | 0 | 0 | n/a | 19.542 | 0.375 | 3.515 |
| LOOP_Waist | 0 | 0 | 0 | n/a | 31.023 | 0.062 | 1.995 |
| LOOP_Hip | 0 | 0 | 0 | n/a | 13.963 | 0.062 | 1.061 |
| LOOP_SkirtMid | 0 | 0 | 0 | n/a | 32.847 | 0.062 | 1.103 |
| LOOP_Pleats | 0 | 0 | 0 | n/a | 52.933 | 0.062 | 1.178 |
| LOOP_HemSupport | 0 | 0 | 0 | n/a | 64.517 | 0.062 | 1.335 |
| LOOP_Hem | 0 | 0 | 0 | n/a | 84.950 | 0.062 | 2.132 |
| LOOP_Lining | 0 | 0 | 0 | n/a | 49.028 | 0.062 | 1.165 |
| RG_Skirt | 2320 | 0 | 0 | 0.749 | 43.626 | 0.060 | 2.125 |
| RG_Hair | 3578 | 696 | 975 | 0.433 | 59.035 | 0.046 | 4.089 |
| RG_Crystal | 2306 | 1462 | 1429 | 0.358 | 85.344 | 0.051 | 3.936 |
| RG_Ribbon | 378 | 60 | 99 | 0.358 | 42.042 | 0.115 | 17.790 |
| RG_Coat | 1901 | 267 | 350 | 0.320 | 40.153 | 0.083 | 1.998 |
| RG_Sleeves | 1600 | 302 | 332 | 0.350 | 42.142 | 0.075 | 3.202 |
| RG_Knees | 288 | 0 | 0 | 0.967 | 11.812 | 0.052 | 3.018 |

## Gates
| gate | value | limit | result |
|---|---|---|---|
| topology.ngons | 0.0 | <= 0 | PASS |
| topology.nonmanifold_edges | 0.0 | <= 0 | PASS |
| topology.nonmanifold_verts | 0.0 | <= 0 | PASS |
| topology.orientation_inconsistent_edges | 0.0 | <= 0 | PASS |
| topology.degenerate_faces | 0.0 | <= 0 | PASS |
| topology.duplicate_verts | 261.0 | <= 0 | **FAIL** |
| topology.duplicate_faces | 0.0 | <= 0 | PASS |
| topology.loose_verts | 0.0 | <= 0 | PASS |
| topology.loose_edges | 0.0 | <= 0 | PASS |
| quads.all.sj_min | 0.3111 | >= 0.3 | PASS |
| quads.all.sj_p05 | 0.7554 | >= 0.6 | PASS |
| quads.regular.angle_dev_p95_deg | 32.6462 | <= 25.0 | **FAIL** |
| quads.regular.aspect_p95 | 7.2359 | <= 2.0 | **FAIL** |
| quads.regular.ortho_cos_p95 | 0.359 | <= 0.26 | **FAIL** |
| quads.regular.opp_edge_angle_p95_deg | 35.1564 | <= 15.0 | **FAIL** |
| edge_flow.hf_residual_p95_deg | 43.4098 | <= 3.0 | **FAIL** |
| edge_flow.hf_residual_max_deg | 270.3141 | <= 10.0 | **FAIL** |
| edge_flow.dturn_p95_deg | 50.9784 | <= 5.0 | **FAIL** |
| edge_flow.zigzag_ratio | 0.0952 | <= 0.03 | **FAIL** |
| edge_flow.spacing_ratio_p95 | 3.0911 | <= 1.35 | **FAIL** |
| density.area_ratio_p95 | 4.6417 | <= 1.6 | **FAIL** |
| poles.max_cluster_size | 419.0 | <= 4 | **FAIL** |
