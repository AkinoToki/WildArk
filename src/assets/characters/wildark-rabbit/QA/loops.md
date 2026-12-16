# Loop / opening check - WA_Rabbit

mesh: base; overall: **PASS**

## Vertex-group loops and arcs

| group | expect | verts | ok | traced edges | problems / ends |
|---|---|---|---|---|---|
| LOOP_KneeCenter_L | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_KneeCenter_R | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_KneeLower_L | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_KneeLower_R | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_KneeUpper_L | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_KneeUpper_R | closed | 12 | yes | 12, 12, 12, 12 |  |
| LOOP_Lining | closed | 72 | yes | 72, 72, 72, 72 |  |
| LOOP_PleatRoot | closed | 72 | yes | 72, 72, 72, 72 |  |
| LOOP_PleatedHem | closed | 72 | yes | 72, 72, 72, 72 |  |
| LOOP_SkirtMid | closed | 72 | yes | 72, 72, 72, 72 |  |
| LOOP_ThighBand_L | closed | 36 | yes | 36, 36, 36, 36 |  |
| LOOP_TrimHem | closed | 72 | yes | 72, 72, 72, 72 |  |
| LOOP_Waist | closed | 72 | yes | 72, 72, 72, 72 |  |

Connectivity only: shape, spacing and deformation are checked separately (retopo_metrics.py, retopo_views.py, pose tests).
