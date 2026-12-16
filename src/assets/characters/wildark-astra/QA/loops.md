# Loop / opening check - WA_Astra

mesh: base; overall: **PASS**

## Vertex-group loops and arcs

| group | expect | verts | ok | traced edges | problems / ends |
|---|---|---|---|---|---|
| LOOP_Hem | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_HemSupport | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_Hip | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_KneeCenter_L | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_KneeCenter_R | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_KneeLower_L | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_KneeLower_R | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_KneeUpper_L | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_KneeUpper_R | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_Lining | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_Pleats | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_SkirtMid | closed | 80 | yes | 80, 80, 80, 80 |  |
| LOOP_SockRim_L | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_SockRim_R | closed | 16 | yes | 16, 16, 16, 16 |  |
| LOOP_Waist | closed | 80 | yes | 80, 80, 80, 80 |  |

Connectivity only: shape, spacing and deformation are checked separately (retopo_metrics.py, retopo_views.py, pose tests).
