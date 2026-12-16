# Retopology QA - WA_Rabbit

**Overall gates: FAIL**

## Counts
- verts 25760, edges 51839, faces 26160 (quads 21618, tris 4542, ngons 0, quad ratio 0.8264)
- components 193, boundary loops 291, Euler 81
- poles 6677 | interior valence {3: 197, 4: 19599, 5: 1718, 6: 473, 7: 85, 8: 52, 9: 23, 10: 5, 11: 8, 12: 3, 13: 1, 16: 9, 17: 1, 18: 1, 24: 2, 26: 2, 43: 1} | boundary valence {2: 534, 3: 2368, 4: 303, 5: 227, 6: 84, 7: 29, 8: 17, 9: 10, 10: 4, 11: 4} | max pole cluster 149

## Edge flow
- paths 17259 (closed loops 551), samples 35131
- high-frequency wobble p95 49.777 deg, max 267.184 deg
- curvature change p95 57.891 deg; zig-zag ratio 0.1015
- spacing ratio along paths p95 5.130

## Quads
- all: SJ min 0.308, SJ p05 0.666, angle dev p95 45.343
- regular: angle dev p95 37.415, aspect p95 9.858, ortho |cos| p95 0.489, opposite-edge angle p95 27.856
- density: neighbour area ratio p95 7.614

## Regions
| region | faces | tris | poles | SJ min | wobble p95 | zig-zag | spacing p95 |
|---|---|---|---|---|---|---|---|
| mixamorig:Hips | 2814 | 442 | 674 | 0.308 | 46.764 | 0.087 | 9.771 |
| mixamorig:Spine | 1820 | 425 | 660 | 0.308 | 57.095 | 0.135 | 10.217 |
| mixamorig:Spine1 | 2056 | 520 | 817 | 0.308 | 62.319 | 0.135 | 10.040 |
| mixamorig:Spine2 | 4898 | 904 | 1429 | 0.308 | 54.330 | 0.115 | 5.568 |
| mixamorig:Neck | 1254 | 180 | 313 | 0.314 | 26.263 | 0.091 | 1.583 |
| mixamorig:Head | 5831 | 979 | 1443 | 0.308 | 44.397 | 0.072 | 3.714 |
| mixamorig:LeftShoulder | 344 | 88 | 160 | 0.368 | 38.382 | 0.067 | 4.687 |
| mixamorig:LeftArm | 277 | 69 | 102 | 0.419 | 44.006 | 0.107 | 4.123 |
| mixamorig:LeftForeArm | 853 | 190 | 265 | 0.326 | 44.092 | 0.124 | 3.000 |
| mixamorig:LeftHand | 623 | 121 | 197 | 0.445 | 28.748 | 0.145 | 2.416 |
| mixamorig:LeftHandThumb1 | 349 | 69 | 120 | 0.450 | 74.343 | 0.114 | 3.154 |
| mixamorig:LeftHandThumb2 | 367 | 69 | 115 | 0.450 | 63.154 | 0.133 | 3.162 |
| mixamorig:LeftHandThumb3 | 214 | 37 | 69 | 0.450 | 67.571 | 0.171 | 2.789 |
| mixamorig:LeftHandIndex1 | 291 | 57 | 103 | 0.445 | 44.292 | 0.192 | 3.494 |
| mixamorig:LeftHandIndex2 | 266 | 58 | 99 | 0.445 | 42.394 | 0.219 | 3.494 |
| mixamorig:LeftHandIndex3 | 89 | 18 | 28 | 0.644 | 37.265 | 0.294 | 1.787 |
| mixamorig:LeftHandMiddle1 | 253 | 53 | 97 | 0.516 | 34.572 | 0.125 | 3.199 |
| mixamorig:LeftHandMiddle2 | 128 | 28 | 34 | 0.489 | 18.054 | 0.115 | 1.562 |
| mixamorig:LeftHandMiddle3 | 94 | 28 | 34 | 0.489 | 20.862 | 0.103 | 1.605 |
| mixamorig:LeftHandRing1 | 216 | 37 | 60 | 0.546 | 21.472 | 0.181 | 1.585 |
| mixamorig:LeftHandRing2 | 140 | 22 | 35 | 0.341 | 28.795 | 0.200 | 1.798 |
| mixamorig:LeftHandRing3 | 92 | 20 | 27 | 0.341 | 35.269 | 0.203 | 1.843 |
| mixamorig:LeftHandPinky1 | 161 | 32 | 63 | 0.546 | 19.845 | 0.191 | 1.655 |
| mixamorig:LeftHandPinky2 | 137 | 15 | 49 | 0.495 | 24.951 | 0.169 | 1.684 |
| mixamorig:LeftHandPinky3 | 71 | 18 | 27 | 0.495 | 30.330 | 0.196 | 2.015 |
| mixamorig:RightShoulder | 336 | 84 | 167 | 0.337 | 39.260 | 0.063 | 4.637 |
| mixamorig:RightArm | 285 | 78 | 124 | 0.348 | 12.514 | 0.079 | 2.637 |
| mixamorig:RightForeArm | 842 | 191 | 277 | 0.348 | 37.654 | 0.104 | 2.616 |
| mixamorig:RightHand | 1012 | 192 | 338 | 0.329 | 53.232 | 0.150 | 3.742 |
| mixamorig:RightHandThumb1 | 310 | 58 | 109 | 0.319 | 32.477 | 0.167 | 3.134 |
| mixamorig:RightHandThumb2 | 380 | 69 | 129 | 0.319 | 32.361 | 0.176 | 3.053 |
| mixamorig:RightHandThumb3 | 286 | 40 | 91 | 0.319 | 34.040 | 0.211 | 3.437 |
| mixamorig:RightHandIndex1 | 352 | 54 | 111 | 0.329 | 65.948 | 0.211 | 4.307 |
| mixamorig:RightHandIndex2 | 505 | 90 | 169 | 0.329 | 55.112 | 0.189 | 4.243 |
| mixamorig:RightHandIndex3 | 68 | 14 | 20 | 0.548 | 44.250 | 0.385 | 1.522 |
| mixamorig:RightHandMiddle1 | 477 | 90 | 167 | 0.329 | 56.674 | 0.151 | 4.359 |
| mixamorig:RightHandMiddle2 | 154 | 29 | 52 | 0.489 | 36.083 | 0.122 | 3.130 |
| mixamorig:RightHandMiddle3 | 98 | 26 | 33 | 0.489 | 24.763 | 0.102 | 1.638 |
| mixamorig:RightHandRing1 | 367 | 75 | 134 | 0.381 | 49.250 | 0.161 | 3.606 |
| mixamorig:RightHandRing2 | 202 | 36 | 75 | 0.341 | 48.456 | 0.140 | 2.578 |
| mixamorig:RightHandRing3 | 99 | 22 | 32 | 0.341 | 38.953 | 0.146 | 1.771 |
| mixamorig:RightHandPinky1 | 560 | 98 | 187 | 0.343 | 56.468 | 0.198 | 3.606 |
| mixamorig:RightHandPinky2 | 102 | 16 | 26 | 0.495 | 24.405 | 0.234 | 1.662 |
| mixamorig:RightHandPinky3 | 101 | 16 | 26 | 0.495 | 24.474 | 0.230 | 1.617 |
| mixamorig:LeftUpLeg | 504 | 11 | 21 | 0.563 | 8.513 | 0.016 | 10.768 |
| mixamorig:LeftLeg | 196 | 0 | 4 | 0.963 | 5.271 | 0.005 | 10.378 |
| mixamorig:LeftFoot | 804 | 144 | 233 | 0.313 | 54.583 | 0.072 | 10.206 |
| mixamorig:LeftToeBase | 436 | 105 | 164 | 0.341 | 54.511 | 0.057 | 10.048 |
| mixamorig:RightUpLeg | 232 | 18 | 31 | 0.563 | 9.878 | 0.033 | 1.768 |
| mixamorig:RightLeg | 167 | 0 | 5 | 0.913 | 12.002 | 0.017 | 2.417 |
| mixamorig:RightFoot | 863 | 131 | 219 | 0.313 | 59.219 | 0.085 | 10.112 |
| mixamorig:RightToeBase | 499 | 100 | 156 | 0.339 | 61.313 | 0.081 | 8.544 |
| WA_Ear_L_01 | 424 | 23 | 52 | 0.358 | 90.732 | 0.093 | 7.392 |
| WA_Ear_L_02 | 559 | 55 | 86 | 0.365 | 120.249 | 0.108 | 6.540 |
| WA_Fringe_L_01 | 174 | 20 | 42 | 0.601 | 38.135 | 0.121 | 2.142 |
| WA_Fringe_L_02 | 686 | 167 | 213 | 0.333 | 38.359 | 0.121 | 2.539 |
| WA_Ear_R_01 | 421 | 19 | 46 | 0.355 | 94.280 | 0.085 | 7.353 |
| WA_Ear_R_02 | 561 | 51 | 83 | 0.355 | 103.360 | 0.092 | 6.784 |
| WA_Fringe_R_01 | 177 | 26 | 42 | 0.604 | 39.256 | 0.135 | 2.132 |
| WA_Fringe_R_02 | 686 | 170 | 214 | 0.387 | 39.374 | 0.120 | 2.517 |
| WA_Pony_C_01 | 222 | 27 | 34 | 0.525 | 26.858 | 0.015 | 1.655 |
| WA_Pony_C_02 | 378 | 34 | 39 | 0.324 | 24.638 | 0.018 | 1.677 |
| WA_Pony_C_03 | 351 | 26 | 38 | 0.324 | 27.085 | 0.037 | 1.961 |
| WA_Pony_C_04 | 289 | 40 | 51 | 0.329 | 44.014 | 0.069 | 4.094 |
| WA_Skirt_F_01 | 226 | 0 | 0 | 0.829 | 31.293 | 0.117 | 2.674 |
| WA_Skirt_F_02 | 180 | 0 | 0 | 0.794 | 42.661 | 0.125 | 4.542 |
| WA_Skirt_FL_01 | 250 | 0 | 0 | 0.794 | 37.114 | 0.111 | 2.752 |
| WA_Skirt_FL_02 | 180 | 0 | 0 | 0.794 | 42.933 | 0.127 | 4.541 |
| WA_Skirt_BL_01 | 250 | 0 | 0 | 0.794 | 37.114 | 0.111 | 2.752 |
| WA_Skirt_BL_02 | 180 | 0 | 0 | 0.794 | 42.933 | 0.127 | 4.541 |
| WA_Skirt_B_01 | 226 | 0 | 0 | 0.829 | 31.293 | 0.117 | 2.674 |
| WA_Skirt_B_02 | 180 | 0 | 0 | 0.794 | 42.661 | 0.125 | 4.542 |
| WA_Skirt_BR_01 | 250 | 0 | 0 | 0.794 | 37.114 | 0.111 | 2.752 |
| WA_Skirt_BR_02 | 180 | 0 | 0 | 0.794 | 42.933 | 0.127 | 4.541 |
| WA_Skirt_FR_01 | 250 | 0 | 0 | 0.794 | 37.114 | 0.111 | 2.752 |
| WA_Skirt_FR_02 | 180 | 0 | 0 | 0.794 | 42.933 | 0.127 | 4.541 |
| WA_Coat_FR_01 | 376 | 70 | 102 | 0.310 | 58.191 | 0.174 | 7.703 |
| WA_Coat_FR_02 | 869 | 270 | 361 | 0.316 | 57.639 | 0.152 | 7.104 |
| WA_Coat_R_01 | 656 | 138 | 193 | 0.308 | 66.542 | 0.172 | 14.595 |
| WA_Coat_R_02 | 80 | 0 | 6 | 0.519 | 33.081 | 0.120 | 4.732 |
| WA_Coat_B_01 | 415 | 126 | 154 | 0.308 | 68.094 | 0.155 | 17.467 |
| WA_Coat_B_02 | 92 | 17 | 31 | 0.475 | 48.333 | 0.126 | 13.265 |
| WA_Coat_L_01 | 239 | 6 | 23 | 0.339 | 51.326 | 0.086 | 5.129 |
| WA_Coat_L_02 | 99 | 0 | 9 | 0.640 | 26.938 | 0.170 | 14.064 |
| WA_Coat_FL_01 | 415 | 50 | 90 | 0.339 | 48.096 | 0.091 | 4.637 |
| WA_Coat_FL_02 | 501 | 104 | 137 | 0.392 | 39.512 | 0.134 | 13.804 |
| WA_Hood_C_01 | 251 | 46 | 55 | 0.457 | 27.751 | 0.065 | 7.153 |
| LOOP_KneeUpper_L | 0 | 0 | 0 | n/a | 3.203 | 0.000 | 1.263 |
| LOOP_KneeCenter_L | 0 | 0 | 0 | n/a | 7.856 | 0.042 | 1.072 |
| LOOP_KneeLower_L | 0 | 0 | 0 | n/a | 2.595 | 0.000 | 1.285 |
| LOOP_KneeUpper_R | 0 | 0 | 0 | n/a | 3.152 | 0.000 | 1.263 |
| LOOP_KneeCenter_R | 0 | 0 | 0 | n/a | 7.852 | 0.042 | 1.071 |
| LOOP_KneeLower_R | 0 | 0 | 0 | n/a | 2.927 | 0.000 | 1.286 |
| LOOP_Waist | 0 | 0 | 0 | n/a | 44.054 | 0.000 | 1.965 |
| LOOP_PleatRoot | 0 | 0 | 0 | n/a | 18.038 | 0.125 | 1.187 |
| LOOP_SkirtMid | 0 | 0 | 0 | n/a | 27.164 | 0.125 | 1.253 |
| LOOP_PleatedHem | 0 | 0 | 0 | n/a | 51.043 | 0.125 | 2.168 |
| LOOP_TrimHem | 0 | 0 | 0 | n/a | 45.225 | 0.125 | 3.779 |
| LOOP_Lining | 0 | 0 | 0 | n/a | 8.402 | 0.125 | 1.060 |
| RG_Skirt | 1224 | 0 | 0 | 0.794 | 45.431 | 0.094 | 4.355 |
| RG_Ponytail | 758 | 94 | 112 | 0.324 | 31.045 | 0.036 | 1.961 |
| RG_Ears | 1651 | 144 | 256 | 0.355 | 99.731 | 0.097 | 6.631 |
| RG_Fringe | 1628 | 337 | 435 | 0.333 | 34.525 | 0.094 | 2.280 |
| RG_Coat | 2423 | 565 | 758 | 0.308 | 54.202 | 0.139 | 10.230 |
| RG_Sleeves | 765 | 156 | 214 | 0.450 | 37.245 | 0.089 | 2.430 |
| RG_Knees | 186 | 0 | 4 | 0.987 | 5.161 | 0.010 | 1.212 |
| RG_ThighBand_L | 288 | 0 | 0 | 0.967 | 5.013 | 0.000 | 11.401 |
| LOOP_ThighBand_L | 0 | 0 | 0 | n/a | 3.337 | 0.000 | 11.661 |

## Gates
| gate | value | limit | result |
|---|---|---|---|
| topology.ngons | 0.0 | <= 0 | PASS |
| topology.nonmanifold_edges | 0.0 | <= 0 | PASS |
| topology.nonmanifold_verts | 0.0 | <= 0 | PASS |
| topology.orientation_inconsistent_edges | 0.0 | <= 0 | PASS |
| topology.degenerate_faces | 0.0 | <= 0 | PASS |
| topology.duplicate_verts | 1081.0 | <= 0 | **FAIL** |
| topology.duplicate_faces | 0.0 | <= 0 | PASS |
| topology.loose_verts | 0.0 | <= 0 | PASS |
| topology.loose_edges | 0.0 | <= 0 | PASS |
| quads.all.sj_min | 0.3078 | >= 0.3 | PASS |
| quads.all.sj_p05 | 0.666 | >= 0.6 | PASS |
| quads.regular.angle_dev_p95_deg | 37.4147 | <= 25.0 | **FAIL** |
| quads.regular.aspect_p95 | 9.858 | <= 2.0 | **FAIL** |
| quads.regular.ortho_cos_p95 | 0.4891 | <= 0.26 | **FAIL** |
| quads.regular.opp_edge_angle_p95_deg | 27.8559 | <= 15.0 | **FAIL** |
| edge_flow.hf_residual_p95_deg | 49.7766 | <= 3.0 | **FAIL** |
| edge_flow.hf_residual_max_deg | 267.1843 | <= 10.0 | **FAIL** |
| edge_flow.dturn_p95_deg | 57.8915 | <= 5.0 | **FAIL** |
| edge_flow.zigzag_ratio | 0.1015 | <= 0.03 | **FAIL** |
| edge_flow.spacing_ratio_p95 | 5.1297 | <= 1.35 | **FAIL** |
| density.area_ratio_p95 | 7.6143 | <= 1.6 | **FAIL** |
| poles.max_cluster_size | 149.0 | <= 4 | **FAIL** |
